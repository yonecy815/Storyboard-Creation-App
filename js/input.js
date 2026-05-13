// タッチ・マウス入力処理
const InputManager = (() => {
  let canvas;
  let mode = 'draw'; // 'draw' | 'select' | 'rough' | 'annotation' | 'annotation-text' | 'text'

  // ドラッグ状態
  let isDrawing = false;
  let drawStart = null;

  // ピンチ・パン状態
  let pointers = new Map();
  let lastPinchDist = null;
  let lastPanPoint  = null;

  // タップ判定
  let tapStartPos  = null;
  let tapStartTime = 0;
  let tapMoved     = false;

  // 選択モード: 線ドラッグ
  let isDragPrepared    = false;
  let isDraggingSegment = false;
  let dragSegLineId     = null;
  let dragStartPagePos  = null;
  let dragCurrentPagePos = null;

  // 選択モード: 端点延長
  let isExtending      = false;
  let extendLineId     = null;
  let extendFixedPoint = null;

  // 選択モード: 素材ドラッグ
  let isMatDragPrepared = false;
  let isMatDragging     = false;
  let matDragId         = null;
  let matDragStartPage  = null;
  let matDragOrigPos    = null;

  // 選択モード: 素材リサイズ
  let isMaterialResizing = false;
  let resizeMaterialId   = null;
  let resizeStartScreen  = null;
  let resizeStartSize    = null;
  let resizeAspectRatio  = 1;

  // 選択モード: テキストドラッグ
  let isTextDragPrepared = false;
  let isTextDragging     = false;
  let textDragId         = null;
  let textDragStartPage  = null;
  let textDragOrigPos    = null;

  const TAP_THRESHOLD    = 10;
  const TAP_TIME         = 300;
  const TAP_HIT_DISTANCE = 12;

  function init(canvasElement) {
    canvas = canvasElement;
    canvas.addEventListener('pointerdown',  onPointerDown);
    canvas.addEventListener('pointermove',  onPointerMove);
    canvas.addEventListener('pointerup',    onPointerUp);
    canvas.addEventListener('pointercancel',onPointerUp);
    canvas.addEventListener('wheel', onWheel, { passive: false });
  }

  function setMode(newMode) {
    mode = newMode;
    cancelCurrentAction();
  }

  function getMode() { return mode; }

  function getHandleAt(screenPos) {
    const selSegs = CanvasManager.getSelectedSegments();
    if (selSegs.length !== 1) return null;
    const seg = LineManager.getAll().find(s => s.id === selSegs[0]);
    if (!seg) return null;
    const ep  = LineManager.getLineEndpoints(seg.lineId) || { start: seg.start, end: seg.end };
    const HIT = 22;
    for (const [which, pt] of [['start', ep.start], ['end', ep.end]]) {
      const sp = Viewport.pageToScreen(pt.x, pt.y);
      if (Math.hypot(screenPos.x - sp.x, screenPos.y - sp.y) < HIT) {
        return { lineId: seg.lineId, fixedPoint: which === 'start' ? ep.end : ep.start };
      }
    }
    return null;
  }

  let _strokeLayer = null; // ストローク開始時のレイヤー名（Undo用）

  function cancelCurrentAction() {
    if (isDrawing && _strokeLayer !== null) {
      LayerManager.endStroke();
      UndoManager.undo(); // ストローク開始時のスナップショットに戻す
      _strokeLayer = null;
    }
    isDrawing = false;
    drawStart = null;
    isExtending = false;
    extendLineId = null;
    extendFixedPoint = null;
    CanvasManager.setPreviewLine(null);

    isMatDragPrepared  = false;
    isMatDragging      = false;
    matDragId          = null;
    matDragOrigPos     = null;
    isMaterialResizing = false;
    resizeMaterialId   = null;
    MaterialLayerManager.setSelected(null);

    isTextDragPrepared = false;
    isTextDragging     = false;
    textDragId         = null;
    textDragOrigPos    = null;
    TextLayerManager.setSelected(null);
  }

  function getLocalPos(e) {
    const rect = canvas.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  function snapToGrid(pt) {
    if (!CanvasManager.getGuide('snap')) return pt;
    const s = 50;
    return { x: Math.round(pt.x / s) * s, y: Math.round(pt.y / s) * s };
  }

  // ─── pointerdown ─────────────────────────────────────────────
  function onPointerDown(e) {
    canvas.setPointerCapture(e.pointerId);
    const pos = getLocalPos(e);
    pointers.set(e.pointerId, pos);

    if (pointers.size === 2) {
      cancelCurrentAction();
      const [p1, p2] = [...pointers.values()];
      lastPinchDist = Math.hypot(p1.x - p2.x, p1.y - p2.y);
      lastPanPoint  = { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 };
      return;
    }

    if (pointers.size === 1) {
      tapStartPos  = pos;
      tapStartTime = Date.now();
      tapMoved     = false;
      isDragPrepared    = false;
      isDraggingSegment = false;
      dragSegLineId     = null;
      isMatDragPrepared = false;
      isMatDragging     = false;
      matDragId         = null;
      isTextDragPrepared = false;
      isTextDragging     = false;
      textDragId         = null;

      if (mode === 'draw') {
        const pp = Viewport.screenToPage(pos.x, pos.y);
        drawStart = snapToGrid(pp);
        isDrawing = true;
      } else if (mode === 'rough' || mode === 'annotation') {
        const pp = Viewport.screenToPage(pos.x, pos.y);
        // ストローク前にUndoスナップショットを保存
        const layerName = LayerManager.getCurrentLayer();
        const snap = LayerManager.snapshotLayer(layerName);
        UndoManager.push(() => { LayerManager.restoreLayer(layerName, snap); CanvasManager.render(); App.markDirty(); });
        _strokeLayer = layerName;
        LayerManager.startStroke(pp.x, pp.y);
        isDrawing = true;
      } else if (mode === 'select') {
        _onSelectDown(pos);
      }
      // text / annotation-text mode: 処理は pointerup (tap確定後) で行う
    }
  }

  function _onSelectDown(pos) {
    const pagePos = Viewport.screenToPage(pos.x, pos.y);

    // 優先1: 線の端点ハンドル
    const handle = getHandleAt(pos);
    if (handle) {
      isExtending = true;
      extendLineId = handle.lineId;
      extendFixedPoint = handle.fixedPoint;
      return;
    }

    // 優先2: 素材リサイズハンドル
    const selMatId = MaterialLayerManager.getSelected();
    if (selMatId !== null && MaterialLayerManager.getResizeHandle(selMatId, pos)) {
      isMaterialResizing = true;
      resizeMaterialId   = selMatId;
      resizeStartScreen  = { ...pos };
      const p = MaterialLayerManager.getPlacement(selMatId);
      resizeStartSize    = { w: p.w, h: p.h };
      resizeAspectRatio  = p.h > 0 ? p.w / p.h : 1;
      return;
    }

    // 優先3: 素材配置
    const mat = MaterialLayerManager.findAt(pagePos.x, pagePos.y);
    if (mat) {
      MaterialLayerManager.setSelected(mat.id);
      TextLayerManager.setSelected(null);
      matDragId         = mat.id;
      matDragStartPage  = pagePos;
      matDragOrigPos    = { x: mat.x, y: mat.y };
      isMatDragPrepared = true;
      CanvasManager.setSelectedSegments([]);
      App.updateSelectionUI(0);
      CanvasManager.render();
      return;
    }
    if (selMatId !== null) { MaterialLayerManager.setSelected(null); CanvasManager.render(); }

    // 優先4: テキスト要素
    const txt = TextLayerManager.findAt(pagePos.x, pagePos.y);
    if (txt) {
      TextLayerManager.setSelected(txt.id);
      textDragId         = txt.id;
      textDragStartPage  = pagePos;
      textDragOrigPos    = { x: txt.x, y: txt.y };
      isTextDragPrepared = true;
      CanvasManager.setSelectedSegments([]);
      App.updateSelectionUI(0);
      CanvasManager.render();
      return;
    }
    if (TextLayerManager.getSelected() !== null) { TextLayerManager.setSelected(null); CanvasManager.render(); }

    // 優先5: 線セグメント
    const threshold = TAP_HIT_DISTANCE / Viewport.getScale();
    const hitSeg = LineManager.findSegmentAt(pagePos.x, pagePos.y, threshold);
    if (hitSeg) {
      dragSegLineId    = hitSeg.lineId;
      dragStartPagePos = pagePos;
      dragCurrentPagePos = pagePos;
      isDragPrepared   = true;
    }
  }

  // ─── pointermove ─────────────────────────────────────────────
  function onPointerMove(e) {
    if (!pointers.has(e.pointerId)) return;
    const pos = getLocalPos(e);
    pointers.set(e.pointerId, pos);

    if (pointers.size === 2) {
      const [p1, p2] = [...pointers.values()];
      const dist   = Math.hypot(p1.x - p2.x, p1.y - p2.y);
      const center = { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 };
      if (lastPinchDist !== null) Viewport.zoomAt(center.x, center.y, dist / lastPinchDist);
      if (lastPanPoint  !== null) Viewport.pan(center.x - lastPanPoint.x, center.y - lastPanPoint.y);
      lastPinchDist = dist;
      lastPanPoint  = center;
      CanvasManager.render();
      updateZoomInfo();
      return;
    }

    if (pointers.size === 1) {
      if (tapStartPos) {
        if (Math.hypot(pos.x - tapStartPos.x, pos.y - tapStartPos.y) > TAP_THRESHOLD) tapMoved = true;
      }

      if ((mode === 'rough' || mode === 'annotation') && isDrawing) {
        const pp = Viewport.screenToPage(pos.x, pos.y);
        LayerManager.continueStroke(pp.x, pp.y);
        CanvasManager.render();
      } else if (mode === 'draw' && isDrawing && drawStart) {
        CanvasManager.setPreviewLine({ start: drawStart, end: snapToGrid(Viewport.screenToPage(pos.x, pos.y)) });
      } else if (mode === 'select') {
        _onSelectMove(pos);
      }
    }
  }

  function _onSelectMove(pos) {
    // 素材リサイズ
    if (isMaterialResizing && resizeMaterialId !== null) {
      const dx   = pos.x - resizeStartScreen.x;
      const newW = Math.max(20, resizeStartSize.w + dx / Viewport.getScale());
      MaterialLayerManager.resizePlacement(resizeMaterialId, newW, newW / resizeAspectRatio);
      CanvasManager.render();
      return;
    }
    // 素材ドラッグ
    if (isMatDragPrepared || isMatDragging) {
      const pp = Viewport.screenToPage(pos.x, pos.y);
      if (!isMatDragging && tapMoved) { isMatDragging = true; isMatDragPrepared = false; }
      if (isMatDragging && matDragId !== null && matDragOrigPos) {
        MaterialLayerManager.setPosition(matDragId,
          matDragOrigPos.x + (pp.x - matDragStartPage.x),
          matDragOrigPos.y + (pp.y - matDragStartPage.y));
        CanvasManager.render();
      }
      return;
    }
    // テキストドラッグ
    if (isTextDragPrepared || isTextDragging) {
      const pp = Viewport.screenToPage(pos.x, pos.y);
      if (!isTextDragging && tapMoved) { isTextDragging = true; isTextDragPrepared = false; }
      if (isTextDragging && textDragId !== null && textDragOrigPos) {
        TextLayerManager.setPosition(textDragId,
          textDragOrigPos.x + (pp.x - textDragStartPage.x),
          textDragOrigPos.y + (pp.y - textDragStartPage.y));
        CanvasManager.render();
      }
      return;
    }
    // 線端点延長プレビュー
    if (isExtending && extendFixedPoint) {
      CanvasManager.setPreviewLine({ start: extendFixedPoint, end: Viewport.screenToPage(pos.x, pos.y) });
      return;
    }
    // 線ドラッグ
    if (isDragPrepared || isDraggingSegment) {
      const pp = Viewport.screenToPage(pos.x, pos.y);
      dragCurrentPagePos = pp;
      if (!isDraggingSegment && tapMoved) { isDraggingSegment = true; isDragPrepared = false; }
      if (isDraggingSegment && dragSegLineId !== null) {
        CanvasManager.setDragLinePreview(dragSegLineId,
          pp.x - dragStartPagePos.x, pp.y - dragStartPagePos.y);
      }
    }
  }

  // ─── pointerup ───────────────────────────────────────────────
  function onPointerUp(e) {
    const pos = pointers.get(e.pointerId);
    pointers.delete(e.pointerId);

    if (pointers.size < 2) { lastPinchDist = null; lastPanPoint = null; }

    if (pointers.size === 0 && pos) {
      const elapsed = Date.now() - tapStartTime;
      const isTap   = !tapMoved && elapsed < TAP_TIME;

      if ((mode === 'rough' || mode === 'annotation') && isDrawing) {
        LayerManager.endStroke();
        isDrawing = false;
        _strokeLayer = null;
        App.markDirty();
        CanvasManager.render();
      } else if (mode === 'draw' && isDrawing && drawStart) {
        const pp = snapToGrid(Viewport.screenToPage(pos.x, pos.y));
        if (Math.hypot(pp.x - drawStart.x, pp.y - drawStart.y) > 5) {
          const snap = LineManager.snapshot();
          UndoManager.push(() => { LineManager.restore(snap); CanvasManager.render(); App.markDirty(); });
          LineManager.addLine(drawStart, pp);
          App.markDirty();
        }
        isDrawing = false;
        drawStart = null;
        CanvasManager.setPreviewLine(null);
        CanvasManager.render();
      } else if (mode === 'text' || mode === 'annotation-text') {
        if (isTap) {
          const pp = Viewport.screenToPage(pos.x, pos.y);
          const panel = document.getElementById('text-input-panel');
          if (!panel.classList.contains('hidden')) {
            // パネル開放中 → 配置位置を移動
            App.updateTextPosition(pp);
          } else {
            // 既存テキストをタップ → 編集、空き場所 → 新規
            const existingText = TextLayerManager.findAt(pp.x, pp.y);
            if (existingText) {
              App.openTextPanel({ x: existingText.x, y: existingText.y }, existingText.id);
            } else {
              App.openTextPanel(pp, null, mode === 'annotation-text');
            }
          }
        }
      } else if (mode === 'select') {
        _onSelectUp(pos, isTap);
      }

      tapStartPos = null;
    }
  }

  function _onSelectUp(pos, isTap) {
    // 素材リサイズ確定
    if (isMaterialResizing) {
      isMaterialResizing = false; resizeMaterialId = null;
      App.markDirty(); CanvasManager.render(); return;
    }
    // 素材ドラッグ確定
    if (isMatDragging) {
      isMatDragging = false; isMatDragPrepared = false; matDragId = null; matDragOrigPos = null;
      App.markDirty(); CanvasManager.render(); return;
    }
    // 素材タップ確定（移動なし）
    if (isMatDragPrepared) {
      isMatDragPrepared = false; matDragId = null;
      App.updateSelectionUI(0); CanvasManager.render(); return;
    }
    // テキストドラッグ確定
    if (isTextDragging) {
      isTextDragging = false; isTextDragPrepared = false; textDragId = null; textDragOrigPos = null;
      App.markDirty(); CanvasManager.render(); return;
    }
    // テキストタップ確定 → 編集パネルを開く
    if (isTextDragPrepared) {
      const tid = textDragId;
      isTextDragPrepared = false; textDragId = null;
      const t = TextLayerManager.getById(tid);
      if (t) App.openTextPanel({ x: t.x, y: t.y }, tid);
      CanvasManager.render(); return;
    }
    // 線端点延長確定
    if (isExtending && extendLineId !== null) {
      const pp = Viewport.screenToPage(pos.x, pos.y);
      LineManager.deleteByLineId(extendLineId);
      LineManager.addLine(extendFixedPoint, pp);
      CanvasManager.setPreviewLine(null);
      CanvasManager.setSelectedSegments([]);
      App.updateSelectionUI(0);
      App.markDirty();
      isExtending = false; extendLineId = null; extendFixedPoint = null;
    } else if (isDraggingSegment && dragSegLineId !== null) {
      LineManager.moveLine(dragSegLineId,
        dragCurrentPagePos.x - dragStartPagePos.x,
        dragCurrentPagePos.y - dragStartPagePos.y);
      CanvasManager.setDragLinePreview(null, 0, 0);
      CanvasManager.setSelectedSegments([]);
      App.updateSelectionUI(0);
      App.markDirty();
    } else if (isTap) {
      // 線タップ選択
      const pp        = Viewport.screenToPage(pos.x, pos.y);
      const threshold = TAP_HIT_DISTANCE / Viewport.getScale();
      const seg       = LineManager.findSegmentAt(pp.x, pp.y, threshold);
      const selSegs   = CanvasManager.getSelectedSegments();
      if (seg) {
        if (selSegs.length === 0) {
          CanvasManager.setSelectedSegments([seg.id]);
          App.updateSelectionUI(1);
        } else if (selSegs.length === 1) {
          if (selSegs[0] === seg.id) {
            CanvasManager.setSelectedSegments([]);
            App.updateSelectionUI(0);
          } else {
            CanvasManager.setSelectedSegments([selSegs[0], seg.id]);
            App.updateSelectionUI(2);
          }
        } else {
          CanvasManager.setSelectedSegments([seg.id]);
          App.updateSelectionUI(1);
        }
      } else {
        CanvasManager.setSelectedSegments([]);
        App.updateSelectionUI(0);
      }
    }

    isDragPrepared = false; isDraggingSegment = false; dragSegLineId = null;
    CanvasManager.render();
  }

  function onWheel(e) {
    e.preventDefault();
    const pos    = getLocalPos(e);
    const factor = e.deltaY < 0 ? 1.1 : 1 / 1.1;
    Viewport.zoomAt(pos.x, pos.y, factor);
    CanvasManager.render();
    updateZoomInfo();
  }

  function updateZoomInfo() {
    const el = document.getElementById('zoom-info');
    if (el) el.textContent = Math.round(Viewport.getScale() * 100) + '%';
  }

  return { init, setMode, getMode, updateZoomInfo };
})();
