// 素材ライブラリ管理
const LibraryManager = (() => {
  const CATEGORIES = ['構図参照', '吹き出し', '効果', '背景・小物', 'キャラクター'];
  let materials = []; // [{id, name, category, tags, dataURL, origWidth, origHeight, createdAt}]
  let nextId = 1;

  async function loadFromStorage() {
    try {
      const data = await Storage.loadLibrary();
      if (data) {
        materials = data.materials || [];
        nextId = data.nextId || (materials.length > 0 ? Math.max(...materials.map(m => m.id)) + 1 : 1);
      }
    } catch (e) {
      console.error('Library load error:', e);
    }
  }

  async function _save() {
    try {
      await Storage.saveLibrary({ id: 'singleton', materials, nextId });
    } catch (e) {
      console.error('Library save error:', e);
    }
  }

  // ─── 白背景透過処理 ───────────────────────────────────────────
  function _removeWhiteBg(dataURL) {
    return new Promise(resolve => {
      const img = new Image();
      img.onload = () => {
        const c = document.createElement('canvas');
        c.width = img.width; c.height = img.height;
        const ctx = c.getContext('2d');
        ctx.drawImage(img, 0, 0);
        const imgData = ctx.getImageData(0, 0, c.width, c.height);
        const d = imgData.data;
        for (let i = 0; i < d.length; i += 4) {
          const r = d[i], g = d[i + 1], b = d[i + 2];
          if (r > 200 && g > 200 && b > 200) {
            const whiteness = (Math.min(r, g, b) - 200) / 55;
            d[i + 3] = Math.round(255 * (1 - whiteness));
          }
        }
        ctx.putImageData(imgData, 0, 0);
        resolve(c.toDataURL('image/png'));
      };
      img.src = dataURL;
    });
  }

  function _readFile(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = e => resolve(e.target.result);
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  function _loadImg(url) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = url;
    });
  }

  // ─── CRUD ────────────────────────────────────────────────────
  async function addFiles(files, category, removeWhite) {
    const added = [];
    for (const file of files) {
      let url = await _readFile(file);
      if (removeWhite) url = await _removeWhiteBg(url);
      const img = await _loadImg(url);
      const mat = {
        id: nextId++,
        name: file.name.replace(/\.[^.]+$/, ''),
        category: category || CATEGORIES[0],
        tags: [],
        dataURL: url,
        origWidth:  img.naturalWidth,
        origHeight: img.naturalHeight,
        createdAt: Date.now()
      };
      materials.push(mat);
      added.push(mat);
    }
    await _save();
    return added;
  }

  function getAll()       { return materials; }
  function getCategories() { return CATEGORIES; }
  function getById(id)    { return materials.find(m => m.id === id) || null; }
  function getByCategory(cat) {
    return cat === 'all' ? [...materials] : materials.filter(m => m.category === cat);
  }

  async function remove(id) {
    materials = materials.filter(m => m.id !== id);
    await _save();
  }

  // ─── ZIP書き出し ──────────────────────────────────────────────
  async function exportZip() {
    if (typeof JSZip === 'undefined') { alert('JSZip が読み込まれていません'); return; }
    const zip = new JSZip();
    const meta = materials.map(m => ({
      id: m.id, name: m.name, category: m.category, tags: m.tags,
      origWidth: m.origWidth, origHeight: m.origHeight, createdAt: m.createdAt,
      file: `materials/${m.id}.png`
    }));
    zip.file('library.json', JSON.stringify({ materials: meta, nextId }, null, 2));
    const folder = zip.folder('materials');
    for (const mat of materials) {
      const b64 = mat.dataURL.split(',')[1];
      if (b64) folder.file(`${mat.id}.png`, b64, { base64: true });
    }
    const blob = await zip.generateAsync({ type: 'blob' });
    _dl(blob, `manga-library-${Date.now()}.zip`);
  }

  // ─── ZIP読み込み ──────────────────────────────────────────────
  async function importZip(file) {
    if (typeof JSZip === 'undefined') { alert('JSZip が読み込まれていません'); return 0; }
    const zip = await JSZip.loadAsync(file);
    const libText = await zip.file('library.json')?.async('string');
    if (!libText) throw new Error('library.json が見つかりません');
    const libData = JSON.parse(libText);
    let count = 0;
    for (const meta of (libData.materials || [])) {
      const zipFile = zip.file(meta.file);
      if (!zipFile) continue;
      const b64 = await zipFile.async('base64');
      const url = `data:image/png;base64,${b64}`;
      if (!materials.find(m => m.name === meta.name && m.category === meta.category)) {
        materials.push({ ...meta, id: nextId++, dataURL: url });
        count++;
      }
    }
    await _save();
    return count;
  }

  function _dl(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename; a.click();
    URL.revokeObjectURL(url);
  }

  return {
    loadFromStorage,
    getAll, getCategories, getById, getByCategory,
    addFiles, remove,
    exportZip, importZip
  };
})();
