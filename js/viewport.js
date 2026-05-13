// ズーム・パン管理
const Viewport = (() => {
  let scale = 1;
  let offsetX = 0;
  let offsetY = 0;
  let pageWidth = 1000;   // 論理座標でのページサイズ
  let pageHeight = 1414;  // B5比率（√2:1の縦長）

  function setCanvasSize(w, h) {
    // 画面いっぱいにフィットするスケール計算
    const sx = (w - 40) / pageWidth;
    const sy = (h - 40) / pageHeight;
    scale = Math.min(sx, sy);
    offsetX = (w - pageWidth * scale) / 2;
    offsetY = (h - pageHeight * scale) / 2;
  }

  function screenToPage(sx, sy) {
    return {
      x: (sx - offsetX) / scale,
      y: (sy - offsetY) / scale
    };
  }

  function pageToScreen(px, py) {
    return {
      x: px * scale + offsetX,
      y: py * scale + offsetY
    };
  }

  function zoomAt(sx, sy, factor) {
    const newScale = Math.max(0.1, Math.min(8, scale * factor));
    const actualFactor = newScale / scale;
    offsetX = sx - (sx - offsetX) * actualFactor;
    offsetY = sy - (sy - offsetY) * actualFactor;
    scale = newScale;
  }

  function pan(dx, dy) {
    offsetX += dx;
    offsetY += dy;
  }

  function reset(canvasW, canvasH) {
    setCanvasSize(canvasW, canvasH);
  }

  function getScale() { return scale; }
  function getOffset() { return { x: offsetX, y: offsetY }; }
  function getPageSize() { return { width: pageWidth, height: pageHeight }; }

  return {
    setCanvasSize,
    screenToPage,
    pageToScreen,
    zoomAt,
    pan,
    reset,
    getScale,
    getOffset,
    getPageSize
  };
})();
