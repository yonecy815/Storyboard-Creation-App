// キャンバス描画
const CanvasManager = (() => {
  let canvas, ctx;
  let dpr = window.devicePixelRatio || 1;

  const guideSettings = {
    outer: true,
    inner: true,
    divide: true,
    grid: true,
    snap: true
  };

  let selectedSegments = []; // [segId, ...] 最大2件。[0]=1本目(赤), [1]=2本目(橙)
  let previewLine = null;     // { start, end } 描画プレビュー
  let dragLinePreview = null; // { lineId, dx, dy } ドラッグ移動プレビュー

  function init(canvasElement) {
    canvas = canvasElement;
    ctx = canvas.getContext('2d');
    resize();
    // ResizeObserver でキャンバス表示サイズの変化を検知
    // （ウィンドウリサイズだけでなく描画ツールパネルの開閉にも対応）
    if (window.ResizeObserver) {
      new ResizeObserver(() => resize()).observe(canvas);
    } else {
      window.addEventListener('resize', resize);
    }
  }

  function resize() {
    const rect = canvas.getBoundingClientRect();
    canvas.width = rect.width * dpr;
    canvas.height = rect.height * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    Viewport.setCanvasSize(rect.width, rect.height);
    render();
  }

  function setGuide(key, value) {
    guideSettings[key] = value;
    render();
  }

  function getGuide(key) {
    return guideSettings[key];
  }

  // 後方互換: 単一選択
  function setSelectedSegment(segId) {
    selectedSegments = segId !== null ? [segId] : [];
    render();
  }
  function getSelectedSegment() {
    return selectedSegments[0] ?? null;
  }
  // 複数選択
  function getSelectedSegments() {
    return selectedSegments;
  }
  function setSelectedSegments(ids) {
    selectedSegments = ids;
    render();
  }

  function setPreviewLine(line) {
    previewLine = line;
    render();
  }

  function render() {
    const w = canvas.width / dpr;
    const h = canvas.height / dpr;
    ctx.clearRect(0, 0, w, h);

    // ページ背景
    drawPageBackground();

    // 補助線
    drawGuides();

    // 描画レイヤー（ラフ・指示）
    drawLayers();

    // 配置素材
    drawMaterials();

    // 線セグメント
    drawSegments();

    // テキスト要素
    drawTexts();

    // エンドポイントハンドル（1本選択中のみ）
    drawHandles();

    // プレビュー
    if (previewLine) {
      drawPreviewLine();
    }
  }

  function drawPageBackground() {
    const ps = Viewport.getPageSize();
    const tl = Viewport.pageToScreen(0, 0);
    const br = Viewport.pageToScreen(ps.width, ps.height);
    ctx.fillStyle = '#fff';
    ctx.fillRect(tl.x, tl.y, br.x - tl.x, br.y - tl.y);
    // ページ縁
    ctx.strokeStyle = '#888';
    ctx.lineWidth = 1;
    ctx.strokeRect(tl.x, tl.y, br.x - tl.x, br.y - tl.y);
  }

  function drawGuides() {
    const ps = Viewport.getPageSize();
    const scale = Viewport.getScale();

    // グリッド（細かいドット）
    if (guideSettings.grid) {
      const step = 50; // 論理座標で50px刻み
      ctx.fillStyle = 'rgba(100, 100, 200, 0.3)';
      for (let x = 0; x <= ps.width; x += step) {
        for (let y = 0; y <= ps.height; y += step) {
          const p = Viewport.pageToScreen(x, y);
          ctx.beginPath();
          ctx.arc(p.x, p.y, 1, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    // 外枠
    if (guideSettings.outer) {
      const tl = Viewport.pageToScreen(0, 0);
      const br = Viewport.pageToScreen(ps.width, ps.height);
      ctx.strokeStyle = 'rgba(255, 100, 100, 0.4)';
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 4]);
      ctx.strokeRect(tl.x, tl.y, br.x - tl.x, br.y - tl.y);
      ctx.setLineDash([]);
    }

    // 内枠
    if (guideSettings.inner) {
      const margin = 0.08;
      const tl = Viewport.pageToScreen(ps.width * margin, ps.height * margin);
      const br = Viewport.pageToScreen(ps.width * (1 - margin), ps.height * (1 - margin));
      ctx.strokeStyle = 'rgba(100, 100, 255, 0.5)';
      ctx.lineWidth = 1;
      ctx.setLineDash([6, 4]);
      ctx.strokeRect(tl.x, tl.y, br.x - tl.x, br.y - tl.y);
      ctx.setLineDash([]);
    }

    // 等分割ガイド（色分け: 2分割=オレンジ, 3分割=緑, 4分割=紫）
    if (guideSettings.divide) {
      ctx.lineWidth = 1.2;
      ctx.setLineDash([5, 5]);

      const divColors = {
        2: 'rgba(255, 150, 0, 0.7)',
        3: 'rgba(40, 200, 80, 0.7)',
        4: 'rgba(180, 80, 255, 0.7)'
      };

      // 横線（縦分割）
      for (const div of [4, 3, 2]) { // 小さい分割を最後（手前）に描く
        ctx.strokeStyle = divColors[div];
        for (let i = 1; i < div; i++) {
          // 2分割と重なる位置はスキップして2分割色が勝つようにする
          if (div === 4 && i === 2) continue; // 4分割 i=2 は 2分割と同じ
          const y = ps.height * i / div;
          const p1 = Viewport.pageToScreen(0, y);
          const p2 = Viewport.pageToScreen(ps.width, y);
          ctx.beginPath();
          ctx.moveTo(p1.x, p1.y);
          ctx.lineTo(p2.x, p2.y);
          ctx.stroke();
        }
      }
      // 2分割の中央線を最後に描いて確実に表示
      ctx.strokeStyle = divColors[2];
      const midY = Viewport.pageToScreen(0, ps.height / 2);
      const midY2 = Viewport.pageToScreen(ps.width, ps.height / 2);
      ctx.beginPath();
      ctx.moveTo(midY.x, midY.y);
      ctx.lineTo(midY2.x, midY2.y);
      ctx.stroke();

      // 縦線（横分割）
      for (const div of [3, 2]) {
        ctx.strokeStyle = divColors[div];
        for (let i = 1; i < div; i++) {
          const x = ps.width * i / div;
          const p1 = Viewport.pageToScreen(x, 0);
          const p2 = Viewport.pageToScreen(x, ps.height);
          ctx.beginPath();
          ctx.moveTo(p1.x, p1.y);
          ctx.lineTo(p2.x, p2.y);
          ctx.stroke();
        }
      }

      ctx.setLineDash([]);
    }
  }

  function drawSegments() {
    const segs = LineManager.getAll();
    const sel0 = selectedSegments[0] ?? null;
    const sel1 = selectedSegments[1] ?? null;
    for (const seg of segs) {
      const isDragged = dragLinePreview && seg.lineId === dragLinePreview.lineId;
      const sx = seg.start.x + (isDragged ? dragLinePreview.dx : 0);
      const sy = seg.start.y + (isDragged ? dragLinePreview.dy : 0);
      const ex = seg.end.x   + (isDragged ? dragLinePreview.dx : 0);
      const ey = seg.end.y   + (isDragged ? dragLinePreview.dy : 0);
      const p1 = Viewport.pageToScreen(sx, sy);
      const p2 = Viewport.pageToScreen(ex, ey);
      const isFirst  = seg.id === sel0;
      const isSecond = sel1 !== null && seg.id === sel1;
      ctx.strokeStyle = isDragged  ? 'rgba(0,180,255,0.85)'
                      : isFirst    ? '#f06'
                      : isSecond   ? '#fa0'
                      : (seg.color || '#000');
      ctx.lineWidth = (isFirst || isSecond) ? (seg.width || 2) + 2 : (seg.width || 2);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();
    }
  }

  function drawLayers() {
    const ps = Viewport.getPageSize();
    const tl = Viewport.pageToScreen(0, 0);
    const br = Viewport.pageToScreen(ps.width, ps.height);
    LayerManager.compositeOnto(ctx, tl.x, tl.y, br.x - tl.x, br.y - tl.y);
  }

  function drawMaterials() {
    MaterialLayerManager.drawOnto(ctx);
  }

  function drawTexts() {
    TextLayerManager.drawOnto(ctx);
  }

  function drawHandles() {
    if (selectedSegments.length !== 1) return;
    const seg = LineManager.getAll().find(s => s.id === selectedSegments[0]);
    if (!seg) return;
    const ep = LineManager.getLineEndpoints(seg.lineId) || { start: seg.start, end: seg.end };
    for (const pt of [ep.start, ep.end]) {
      const sp = Viewport.pageToScreen(pt.x, pt.y);
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, 9, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255, 220, 0, 0.92)';
      ctx.fill();
      ctx.strokeStyle = '#f80';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }

  function setDragLinePreview(lineId, dx, dy) {
    dragLinePreview = lineId !== null ? { lineId, dx, dy } : null;
    render();
  }

  function drawPreviewLine() {
    const p1 = Viewport.pageToScreen(previewLine.start.x, previewLine.start.y);
    const p2 = Viewport.pageToScreen(previewLine.end.x, previewLine.end.y);
    ctx.strokeStyle = 'rgba(0, 150, 255, 0.7)';
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y);
    ctx.lineTo(p2.x, p2.y);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  function getCanvas() {
    return canvas;
  }

  return {
    init,
    render,
    resize,
    setGuide,
    getGuide,
    setSelectedSegment,
    getSelectedSegment,
    getSelectedSegments,
    setSelectedSegments,
    setPreviewLine,
    setDragLinePreview,
    getCanvas
  };
})();
