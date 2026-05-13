// テキスト要素管理
const TextLayerManager = (() => {
  let texts = []; // [{id, text, x, y, fontSize, color}]
  let nextId = 1;
  let selectedId = null;
  let markerPos = null; // 配置プレビューマーカー位置（ページ座標）

  // ページ座標でのフォントサイズ（ビューポートのscaleで自動スケール）
  const FONT_SIZES = { sm: 48, md: 72, lg: 108 };

  function getAll()       { return texts; }
  function getSelected()  { return selectedId; }
  function setSelected(id){ selectedId = id; }
  function getById(id)    { return texts.find(t => t.id === id) || null; }

  // ─── CRUD ────────────────────────────────────────────────────
  function add(text, x, y, fontSize, color) {
    if (!text.trim()) return null;
    const t = {
      id: nextId++,
      text,
      x, y,
      fontSize: fontSize || FONT_SIZES.md,
      color:    color    || '#1a1a1a'
    };
    texts.push(t);
    return t;
  }

  function update(id, changes) {
    const t = getById(id);
    if (t) Object.assign(t, changes);
  }

  function remove(id) {
    texts = texts.filter(t => t.id !== id);
    if (selectedId === id) selectedId = null;
  }

  function setPosition(id, x, y) {
    const t = getById(id);
    if (t) { t.x = x; t.y = y; }
  }

  // ─── ヒット判定（ページ座標）─────────────────────────────────
  function findAt(px, py) {
    const pad = 10 / Viewport.getScale();
    for (let i = texts.length - 1; i >= 0; i--) {
      const t = texts[i];
      const lines = t.text.split('\n');
      const lh  = t.fontSize * 1.3;
      const h   = lines.length * lh;
      const maxChars = Math.max(...lines.map(l => l.length), 1);
      const w   = maxChars * t.fontSize * 0.65;
      if (px >= t.x - pad && px <= t.x + w + pad &&
          py >= t.y - pad && py <= t.y + h + pad) {
        return t;
      }
    }
    return null;
  }

  // ─── 配置マーカー ─────────────────────────────────────────────
  function setMarker(pos)   { markerPos = pos; }
  function clearMarker()    { markerPos = null; }

  // ─── 描画 ─────────────────────────────────────────────────────
  function drawOnto(ctx) {
    const scale = Viewport.getScale();
    for (const t of texts) {
      const sp = Viewport.pageToScreen(t.x, t.y);
      const fs = Math.max(8, Math.round(t.fontSize * scale));
      const lh = fs * 1.3;
      ctx.save();
      ctx.font         = `${fs}px sans-serif`;
      ctx.fillStyle    = t.color;
      ctx.textBaseline = 'top';
      t.text.split('\n').forEach((line, i) => {
        ctx.fillText(line, sp.x, sp.y + i * lh);
      });

      // 選択枠
      if (t.id === selectedId) {
        const lines = t.text.split('\n');
        const maxW  = Math.max(...lines.map(l => ctx.measureText(l).width));
        const totalH = lines.length * lh;
        ctx.strokeStyle = '#00aaff';
        ctx.lineWidth   = 1.5;
        ctx.setLineDash([4, 4]);
        ctx.strokeRect(sp.x - 4, sp.y - 4, maxW + 8, totalH + 8);
        ctx.setLineDash([]);
      }
      ctx.restore();
    }

    // 配置マーカー（テキスト入力パネルが開いているとき）
    if (markerPos) {
      const sp = Viewport.pageToScreen(markerPos.x, markerPos.y);
      ctx.save();
      ctx.strokeStyle = '#00aaff';
      ctx.lineWidth   = 2;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(sp.x - 10, sp.y); ctx.lineTo(sp.x + 10, sp.y);
      ctx.moveTo(sp.x, sp.y);      ctx.lineTo(sp.x, sp.y + 18);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }
  }

  // エクスポート用（ctx はすでに scale(SCALE,SCALE) 済み）
  function drawForExport(ctx) {
    for (const t of texts) {
      const lh = t.fontSize * 1.3;
      ctx.save();
      ctx.font         = `${t.fontSize}px sans-serif`;
      ctx.fillStyle    = t.color;
      ctx.textBaseline = 'top';
      t.text.split('\n').forEach((line, i) => {
        ctx.fillText(line, t.x, t.y + i * lh);
      });
      ctx.restore();
    }
  }

  // ─── シリアライズ ─────────────────────────────────────────────
  function serialize() {
    return { texts: texts.map(t => ({ ...t })), nextId };
  }

  function deserialize(data) {
    if (!data) return;
    texts  = (data.texts || []).map(t => ({ ...t }));
    nextId = data.nextId || (texts.length + 1);
  }

  function clear() {
    texts      = [];
    selectedId = null;
    markerPos  = null;
  }

  return {
    FONT_SIZES,
    getAll, getSelected, setSelected, getById,
    add, update, remove, setPosition, findAt,
    setMarker, clearMarker,
    drawOnto, drawForExport,
    serialize, deserialize, clear
  };
})();
