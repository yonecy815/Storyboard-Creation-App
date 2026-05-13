// 配置素材レイヤー管理
const MaterialLayerManager = (() => {
  let placements = []; // [{id, materialId, x, y, w, h, opacity}] page座標
  let nextId = 1;
  let selectedId = null;
  const imgCache = {}; // materialId -> HTMLImageElement

  function getAll()       { return placements; }
  function getSelected()  { return selectedId; }
  function setSelected(id) { selectedId = id; }
  function getPlacement(id) { return placements.find(p => p.id === id) || null; }

  function _preload(materialId) {
    if (imgCache[materialId]) return;
    const mat = LibraryManager.getById(materialId);
    if (!mat) return;
    const img = new Image();
    img.onload = () => { imgCache[materialId] = img; CanvasManager.render(); };
    img.src = mat.dataURL;
  }

  // ─── 配置操作 ─────────────────────────────────────────────────
  function addPlacement(materialId, cx, cy) {
    const mat = LibraryManager.getById(materialId);
    if (!mat) return null;
    const ps = Viewport.getPageSize();
    const w  = Math.min(mat.origWidth, ps.width * 0.3);
    const h  = mat.origHeight * (w / mat.origWidth);
    const p  = { id: nextId++, materialId, x: cx - w / 2, y: cy - h / 2, w, h, opacity: 1.0 };
    placements.push(p);
    _preload(materialId);
    return p;
  }

  function removePlacement(id) {
    placements = placements.filter(p => p.id !== id);
    if (selectedId === id) selectedId = null;
  }

  function setPosition(id, x, y) {
    const p = getPlacement(id);
    if (p) { p.x = x; p.y = y; }
  }

  function resizePlacement(id, w, h) {
    const p = getPlacement(id);
    if (p) { p.w = Math.max(10, w); p.h = Math.max(10, h); }
  }

  // ─── ヒット判定 ──────────────────────────────────────────────
  function findAt(px, py) {
    for (let i = placements.length - 1; i >= 0; i--) {
      const p = placements[i];
      if (px >= p.x && px <= p.x + p.w && py >= p.y && py <= p.y + p.h) return p;
    }
    return null;
  }

  // 選択中の素材のリサイズハンドル（右下角）に当たっているか
  function getResizeHandle(placementId, screenPos) {
    const p = getPlacement(placementId);
    if (!p) return false;
    const br = Viewport.pageToScreen(p.x + p.w, p.y + p.h);
    return Math.hypot(screenPos.x - br.x, screenPos.y - br.y) < 20;
  }

  // ─── 描画 ─────────────────────────────────────────────────────
  function drawOnto(ctx) {
    for (const p of placements) {
      const img = imgCache[p.materialId];
      if (!img) { _preload(p.materialId); continue; }
      const tl = Viewport.pageToScreen(p.x, p.y);
      const br = Viewport.pageToScreen(p.x + p.w, p.y + p.h);

      ctx.globalAlpha = p.opacity;
      ctx.drawImage(img, tl.x, tl.y, br.x - tl.x, br.y - tl.y);
      ctx.globalAlpha = 1.0;

      if (p.id === selectedId) {
        ctx.strokeStyle = '#00aaff';
        ctx.lineWidth = 2;
        ctx.setLineDash([5, 5]);
        ctx.strokeRect(tl.x, tl.y, br.x - tl.x, br.y - tl.y);
        ctx.setLineDash([]);
        // リサイズハンドル（右下角）
        ctx.fillStyle = '#00aaff';
        ctx.beginPath();
        ctx.arc(br.x, br.y, 9, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    }
  }

  // エクスポート用（ctx はすでに ctx.scale(SCALE, SCALE) 済み、ページ座標で描画）
  function drawForExport(ctx) {
    for (const p of placements) {
      const img = imgCache[p.materialId];
      if (!img) continue;
      ctx.globalAlpha = p.opacity;
      ctx.drawImage(img, p.x, p.y, p.w, p.h);
      ctx.globalAlpha = 1.0;
    }
  }

  // ─── シリアライズ ─────────────────────────────────────────────
  function serialize() {
    return { placements: placements.map(p => ({ ...p })), nextId };
  }

  function deserialize(data) {
    if (!data) return;
    placements = (data.placements || []).map(p => ({ ...p }));
    nextId     = data.nextId || (placements.length + 1);
    for (const p of placements) _preload(p.materialId);
  }

  function clear() {
    placements = [];
    selectedId = null;
  }

  return {
    getAll, getSelected, setSelected, getPlacement,
    addPlacement, removePlacement, setPosition, resizePlacement,
    findAt, getResizeHandle,
    drawOnto, drawForExport,
    serialize, deserialize, clear
  };
})();
