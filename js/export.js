// エクスポート機能
const Exporter = (() => {
  const SCALE = 2; // 書き出し解像度倍率

  // ─── PNG書き出し ──────────────────────────────────────────────
  function _buildCanvas(opts = {}) {
    const { includeRough = true, includeAnnotation = true, includeLines = true, includeMaterials = true } = opts;
    const ps = Viewport.getPageSize();
    const c  = document.createElement('canvas');
    c.width  = Math.round(ps.width  * SCALE);
    c.height = Math.round(ps.height * SCALE);
    const ctx = c.getContext('2d');

    // 白背景
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, c.width, c.height);

    ctx.save();
    ctx.scale(SCALE, SCALE);

    // ラフ描画レイヤー
    if (includeRough) {
      LayerManager.compositeLayerOnto(ctx, 'rough', 0, 0, ps.width, ps.height);
    }

    // 指示アノテーションレイヤー
    if (includeAnnotation) {
      LayerManager.compositeLayerOnto(ctx, 'annotation', 0, 0, ps.width, ps.height);
    }

    // 配置素材
    if (includeMaterials) {
      MaterialLayerManager.drawForExport(ctx);
    }

    // テキスト要素
    TextLayerManager.drawForExport(ctx);

    // コマ割り線
    if (includeLines) {
      ctx.strokeStyle = '#000000';
      ctx.lineWidth   = 2;
      ctx.lineCap     = 'round';
      for (const seg of LineManager.getAll()) {
        ctx.beginPath();
        ctx.moveTo(seg.start.x, seg.start.y);
        ctx.lineTo(seg.end.x,   seg.end.y);
        ctx.stroke();
      }
    }

    ctx.restore();
    return c;
  }

  function _download(canvas, filename) {
    const link = document.createElement('a');
    link.download = filename;
    link.href = canvas.toDataURL('image/png');
    link.click();
  }

  // フル書き出し（全レイヤー）
  function exportFullPNG() {
    const c = _buildCanvas({ includeRough: true, includeAnnotation: true, includeLines: true });
    _download(c, `manga-full-${_ts()}.png`);
  }

  // ラフのみ（指示アノテーションなし）
  function exportRoughPNG() {
    const c = _buildCanvas({ includeRough: true, includeAnnotation: false, includeLines: true });
    _download(c, `manga-rough-${_ts()}.png`);
  }

  // 線画強調版（コントラスト上げてControlNet Scribble用）
  function exportLinePNG() {
    const c = _buildCanvas({ includeRough: false, includeAnnotation: false, includeLines: true, includeMaterials: false });
    // 線を太く
    const ps = Viewport.getPageSize();
    const ctx = c.getContext('2d');
    ctx.save();
    ctx.scale(SCALE, SCALE);
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    for (const seg of LineManager.getAll()) {
      ctx.beginPath();
      ctx.moveTo(seg.start.x, seg.start.y);
      ctx.lineTo(seg.end.x,   seg.end.y);
      ctx.stroke();
    }
    ctx.restore();
    _download(c, `manga-lines-${_ts()}.png`);
  }

  // ─── プロンプト書き出し ───────────────────────────────────────
  function exportPromptTxt() {
    const text = PromptManager.buildExportText();
    _downloadText(text, `manga-prompts-${_ts()}.txt`, 'text/plain');
  }

  function exportPromptJSON() {
    const text = PromptManager.buildExportJSON();
    _downloadText(text, `manga-prompts-${_ts()}.json`, 'application/json');
  }

  function _downloadText(text, filename, type) {
    const blob = new Blob([text], { type });
    const link = document.createElement('a');
    link.download = filename;
    link.href = URL.createObjectURL(blob);
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10000);
  }

  function _ts() {
    return new Date().toISOString().slice(0, 16).replace(/[T:]/g, '-');
  }

  return { exportFullPNG, exportRoughPNG, exportLinePNG, exportPromptTxt, exportPromptJSON };
})();
