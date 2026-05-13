// 描画レイヤー管理（ラフ・指示アノテーション）
const LayerManager = (() => {
  let pageW = 1000;
  let pageH = 1414;

  // オフスクリーンキャンバス（ページ座標空間）
  const canvases = {};
  const LAYER_NAMES = ['rough', 'annotation'];

  let currentLayer = 'rough';
  let lastPagePoint = null;

  const tool = {
    color: '#1a1a1a',
    size: 3,       // ページ論理座標での線幅の半径
    isEraser: false
  };

  // デフォルト色（モードごと）
  const LAYER_DEFAULTS = {
    rough:      { color: '#1a1a1a', size: 3 },
    annotation: { color: '#cc0000', size: 2 }
  };

  function init() {
    const ps = Viewport.getPageSize();
    pageW = ps.width;
    pageH = ps.height;
    for (const name of LAYER_NAMES) {
      if (!canvases[name]) {
        canvases[name] = document.createElement('canvas');
      }
      canvases[name].width  = pageW;
      canvases[name].height = pageH;
    }
  }

  function setCurrentLayer(name) {
    currentLayer = name;
    // モード切替でデフォルトツールを適用
    if (LAYER_DEFAULTS[name] && !tool.isEraser) {
      Object.assign(tool, LAYER_DEFAULTS[name]);
    }
  }
  function getCurrentLayer() { return currentLayer; }

  function setTool(updates) { Object.assign(tool, updates); }
  function getTool() { return { ...tool }; }

  // ─── ストローク描画 ───────────────────────────────────────────
  function _applySettings(ctx) {
    if (tool.isEraser) {
      ctx.globalCompositeOperation = 'destination-out';
      ctx.strokeStyle = 'rgba(0,0,0,1)';
      ctx.fillStyle   = 'rgba(0,0,0,1)';
      ctx.lineWidth   = tool.size * 10;
    } else {
      ctx.globalCompositeOperation = 'source-over';
      ctx.strokeStyle = tool.color;
      ctx.fillStyle   = tool.color;
      ctx.lineWidth   = tool.size * 2;
    }
    ctx.lineCap  = 'round';
    ctx.lineJoin = 'round';
  }

  function _restore(ctx) {
    ctx.globalCompositeOperation = 'source-over';
  }

  function startStroke(px, py) {
    lastPagePoint = { x: px, y: py };
    const ctx = canvases[currentLayer]?.getContext('2d');
    if (!ctx) return;
    _applySettings(ctx);
    ctx.beginPath();
    ctx.arc(px, py, tool.isEraser ? tool.size * 5 : tool.size * 0.8, 0, Math.PI * 2);
    ctx.fill();
    _restore(ctx);
  }

  function continueStroke(px, py) {
    if (!lastPagePoint) return;
    const ctx = canvases[currentLayer]?.getContext('2d');
    if (!ctx) return;
    _applySettings(ctx);
    ctx.beginPath();
    ctx.moveTo(lastPagePoint.x, lastPagePoint.y);
    ctx.lineTo(px, py);
    ctx.stroke();
    _restore(ctx);
    lastPagePoint = { x: px, y: py };
  }

  function endStroke() {
    lastPagePoint = null;
  }

  // ─── 合成・クリア ─────────────────────────────────────────────
  // ctx に対してスクリーン座標 (sx, sy, sw, sh) へ描画
  function compositeOnto(ctx, sx, sy, sw, sh) {
    for (const name of LAYER_NAMES) {
      const c = canvases[name];
      if (c) ctx.drawImage(c, sx, sy, sw, sh);
    }
  }

  // エクスポート用：指定レイヤーのみ合成
  function compositeLayerOnto(ctx, layerName, sx, sy, sw, sh) {
    const c = canvases[layerName];
    if (c) ctx.drawImage(c, sx, sy, sw, sh);
  }

  function clearLayer(name) {
    const c = canvases[name || currentLayer];
    if (c) c.getContext('2d').clearRect(0, 0, c.width, c.height);
  }

  function snapshotLayer(name) {
    const c = canvases[name || currentLayer];
    if (!c) return null;
    return c.getContext('2d').getImageData(0, 0, c.width, c.height);
  }

  function restoreLayer(name, imageData) {
    const c = canvases[name || currentLayer];
    if (!c || !imageData) return;
    c.getContext('2d').putImageData(imageData, 0, 0);
  }

  // ページ切替用: 全レイヤーをクリア後にdataURLから非同期で復元
  function deserializeAsync(data) {
    for (const name of LAYER_NAMES) clearLayer(name);
    if (!data) return Promise.resolve();
    const promises = LAYER_NAMES.map(name => {
      if (!data[name] || !canvases[name]) return Promise.resolve();
      return new Promise(resolve => {
        const img = new Image();
        const c = canvases[name];
        img.onload = () => {
          c.getContext('2d').clearRect(0, 0, c.width, c.height);
          c.getContext('2d').drawImage(img, 0, 0);
          resolve();
        };
        img.onerror = resolve;
        img.src = data[name];
      });
    });
    return Promise.all(promises);
  }

  // ─── シリアライズ ─────────────────────────────────────────────
  function serialize() {
    const data = {};
    for (const name of LAYER_NAMES) {
      const c = canvases[name];
      if (c) data[name] = c.toDataURL();
    }
    return data;
  }

  function deserialize(data) {
    if (!data) return;
    for (const name of LAYER_NAMES) {
      if (!data[name] || !canvases[name]) continue;
      const img = new Image();
      const c = canvases[name];
      img.onload = () => {
        c.getContext('2d').clearRect(0, 0, c.width, c.height);
        c.getContext('2d').drawImage(img, 0, 0);
      };
      img.src = data[name];
    }
  }

  return {
    init,
    startStroke, continueStroke, endStroke,
    compositeOnto, compositeLayerOnto,
    setCurrentLayer, getCurrentLayer,
    setTool, getTool,
    clearLayer, snapshotLayer, restoreLayer,
    serialize, deserialize, deserializeAsync
  };
})();
