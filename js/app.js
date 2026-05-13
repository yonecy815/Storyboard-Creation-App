// メイン制御
const App = (() => {
  let dirty = false;
  let saveTimer = null;
  let angleModalOriginalSeg = null;
  let currentPromptTarget = null;
  let currentLibCat = 'all';

  // プライマリモード状態
  let currentPrimary = 'line';

  // テキストパネル状態
  let textPanelPagePos   = null;
  let textPanelEditId    = null;
  let textPanelOrigState = null;
  let textFontSize = 72;
  let textColor    = '#1a1a1a';

  // ─── 初期化 ───────────────────────────────────────────────────
  async function init() {
    try {
      await Storage.open();
      await LibraryManager.loadFromStorage();
    } catch (e) { console.error('Storage init error:', e); }

    const canvas = document.getElementById('main-canvas');
    CanvasManager.init(canvas);
    LayerManager.init();
    InputManager.init(canvas);
    setupUI();
    buildTemplateChips();
    buildLibraryCategoryBtns();

    // 保存データを読み込み
    try {
      const saved = await Storage.loadPage('project');
      if (saved?.pages?.pages) {
        // 新形式（複数ページ）
        await PageManager.deserializeAll(saved.pages);
      } else {
        // 旧形式（単一ページ）→マイグレーション
        const old = await Storage.loadPage('default-page');
        PageManager.init();
        if (old) {
          if (old.lines)              LineManager.deserialize(old.lines);
          if (old.prompts)            PromptManager.deserialize(old.prompts);
          if (old.materialPlacements) MaterialLayerManager.deserialize(old.materialPlacements);
          if (old.texts)              TextLayerManager.deserialize(old.texts);
          if (old.layers)             await LayerManager.deserializeAsync(old.layers);
          PageManager.saveCurrentPage();
          markDirty();
        }
      }
    } catch (e) {
      console.error('Load error:', e);
      PageManager.init();
    }
    if (PageManager.getPages().length === 0) PageManager.init();

    DriveManager.setOnAuthChange(updateDriveUI);

    renderPageTabs();
    renderPanelList();
    CanvasManager.render();
    InputManager.updateZoomInfo();
  }

  // ─── UI セットアップ ─────────────────────────────────────────
  function setupUI() {
    // ── プライマリモードボタン ──
    document.querySelectorAll('.primary-btn').forEach(btn => {
      btn.addEventListener('click', () => setPrimaryMode(btn.dataset.primary));
    });

    // ── 線 サブツール ──
    document.getElementById('btn-select').addEventListener('click', () => {
      const isSelect = InputManager.getMode() === 'select';
      if (isSelect) {
        InputManager.setMode('draw');
        document.getElementById('btn-select').classList.remove('active');
        showToast('線モード: タップ&ドラッグで線を引く');
      } else {
        InputManager.setMode('select');
        document.getElementById('btn-select').classList.add('active');
        showToast('選択モード: 線/テキスト/素材をタップして選択');
      }
      closeTextPanel();
      CanvasManager.setSelectedSegments([]);
      updateSelectionUI(0);
    });

    document.getElementById('btn-delete').addEventListener('click', handleDelete);
    document.getElementById('btn-angle').addEventListener('click', openAngleModal);
    document.getElementById('btn-divide').addEventListener('click', openDivideModal);

    // ── ラフ サブツール ──
    document.getElementById('btn-rough-pen').addEventListener('click', () => {
      document.getElementById('btn-rough-pen').classList.add('active');
      document.getElementById('btn-rough-stamp').classList.remove('active');
      InputManager.setMode('rough');
      document.getElementById('draw-tools').classList.remove('hidden');
      CanvasManager.resize();
      showToast('ラフ描画: 指でなぞって描く / 2本指でズーム&パン');
    });

    document.getElementById('btn-rough-stamp').addEventListener('click', () => {
      document.getElementById('btn-rough-stamp').classList.add('active');
      document.getElementById('btn-rough-pen').classList.remove('active');
      document.getElementById('draw-tools').classList.add('hidden');
      CanvasManager.resize();
      openLibraryModal();
      showToast('スタンプ: ライブラリから素材を選んで配置');
    });

    // ── 指示 サブツール ──
    document.getElementById('btn-anno-pen').addEventListener('click', () => {
      document.getElementById('btn-anno-pen').classList.add('active');
      document.getElementById('btn-anno-text').classList.remove('active');
      InputManager.setMode('annotation');
      document.getElementById('draw-tools').classList.remove('hidden');
      closeTextPanel();
      CanvasManager.resize();
      showToast('指示描画: 赤で指示を描く / 2本指でズーム&パン');
    });

    document.getElementById('btn-anno-text').addEventListener('click', () => {
      document.getElementById('btn-anno-text').classList.add('active');
      document.getElementById('btn-anno-pen').classList.remove('active');
      InputManager.setMode('annotation-text');
      document.getElementById('draw-tools').classList.add('hidden');
      CanvasManager.resize();
      showToast('指示テキスト: 場所をタップして指示を入力（赤）');
    });

    // ── リセットビュー（全モード共通） ──
    const resetView = () => {
      const c = document.getElementById('main-canvas');
      const rect = c.getBoundingClientRect();
      Viewport.reset(rect.width, rect.height);
      CanvasManager.render();
      InputManager.updateZoomInfo();
    };
    document.getElementById('btn-reset-view').addEventListener('click', resetView);
    document.getElementById('btn-reset-view-r').addEventListener('click', resetView);
    document.getElementById('btn-reset-view-a').addEventListener('click', resetView);

    // ── Undo（全モード共通） ──
    const doUndo = () => { UndoManager.undo(); CanvasManager.render(); markDirty(); };
    document.getElementById('btn-undo').addEventListener('click', doUndo);
    document.getElementById('btn-undo-r').addEventListener('click', doUndo);
    document.getElementById('btn-undo-a').addEventListener('click', doUndo);
    UndoManager.setOnUpdate(() => {
      const can = UndoManager.canUndo();
      document.querySelectorAll('[data-undo]').forEach(b => { b.disabled = !can; });
    });

    // ── 全消去（全モード共通） ──
    const doClear = () => {
      if (confirm('このページの全ての線・描画・テキスト・素材配置を消去します。よろしいですか？')) {
        UndoManager.clear();
        LineManager.clear();
        LayerManager.clearLayer('rough');
        LayerManager.clearLayer('annotation');
        MaterialLayerManager.clear();
        TextLayerManager.clear();
        CanvasManager.setSelectedSegments([]);
        updateSelectionUI(0);
        CanvasManager.render();
        markDirty();
      }
    };
    document.getElementById('btn-clear').addEventListener('click', doClear);
    document.getElementById('btn-clear-r').addEventListener('click', doClear);
    document.getElementById('btn-clear-a').addEventListener('click', doClear);

    // ── その他 サブツール ──
    document.getElementById('btn-guides').addEventListener('click', () => {
      document.getElementById('guides-modal').classList.remove('hidden');
    });
    document.getElementById('btn-prompt').addEventListener('click', openPromptModal);
    document.getElementById('btn-library').addEventListener('click', openLibraryModal);
    document.getElementById('btn-export-open').addEventListener('click', () => {
      updateDriveUI();
      document.getElementById('export-modal').classList.remove('hidden');
    });

    // ── モーダル共通 ──
    document.getElementById('angle-cancel').addEventListener('click', cancelAngle);
    document.getElementById('angle-apply').addEventListener('click', applyAngle);
    const angleInput  = document.getElementById('angle-input');
    const angleSlider = document.getElementById('angle-slider');
    angleInput.addEventListener('input',  () => { angleSlider.value = angleInput.value;  previewAngle(parseFloat(angleInput.value)); });
    angleSlider.addEventListener('input', () => { angleInput.value  = angleSlider.value; previewAngle(parseFloat(angleSlider.value)); });

    document.getElementById('divide-cancel').addEventListener('click', closeDivideModal);
    document.getElementById('divide-apply').addEventListener('click', applyDivide);

    document.getElementById('guides-close').addEventListener('click', () => {
      document.getElementById('guides-modal').classList.add('hidden');
    });
    ['outer','inner','divide','grid','snap'].forEach(key => {
      const el = document.getElementById('guide-' + key);
      el.checked = CanvasManager.getGuide(key);
      el.addEventListener('change', () => CanvasManager.setGuide(key, el.checked));
    });

    // ── 描画ツールパネル ──
    document.querySelectorAll('.color-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.color-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        LayerManager.setTool({ color: btn.dataset.color, isEraser: false });
        document.getElementById('btn-eraser').classList.remove('active');
      });
    });
    document.querySelectorAll('.size-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.size-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        LayerManager.setTool({ size: parseInt(btn.dataset.size, 10) });
      });
    });
    document.getElementById('btn-eraser').addEventListener('click', () => {
      const t = LayerManager.getTool();
      const next = !t.isEraser;
      LayerManager.setTool({ isEraser: next });
      document.getElementById('btn-eraser').classList.toggle('active', next);
    });
    document.getElementById('btn-clear-layer').addEventListener('click', () => {
      const layer = LayerManager.getCurrentLayer();
      if (confirm(`「${layer}」レイヤーの描画を全て消去しますか？`)) {
        const snap = LayerManager.snapshotLayer(layer);
        UndoManager.push(() => { LayerManager.restoreLayer(layer, snap); CanvasManager.render(); markDirty(); });
        LayerManager.clearLayer(layer);
        CanvasManager.render();
        markDirty();
      }
    });

    // ── テキストパネル ──
    document.getElementById('text-input-confirm').addEventListener('click', confirmText);
    document.getElementById('text-input-cancel').addEventListener('click', () => closeTextPanel(true));

    const sizeSlider  = document.getElementById('text-size-slider');
    const sizeDisplay = document.getElementById('text-size-display');
    sizeSlider.addEventListener('input', () => {
      textFontSize = parseInt(sizeSlider.value, 10);
      sizeDisplay.textContent = sizeSlider.value;
      if (textPanelEditId !== null) {
        TextLayerManager.update(textPanelEditId, { fontSize: textFontSize });
        CanvasManager.render();
      }
    });

    document.querySelectorAll('.txt-color-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.txt-color-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        textColor = btn.dataset.color;
        if (textPanelEditId !== null) {
          TextLayerManager.update(textPanelEditId, { color: textColor });
          CanvasManager.render();
        }
      });
    });

    // ── ライブラリ ──
    document.getElementById('library-close').addEventListener('click', closeLibraryModal);
    document.getElementById('lib-file-input').addEventListener('change', onLibraryFilesSelected);
    document.getElementById('lib-zip-export').addEventListener('click', () => LibraryManager.exportZip());
    document.getElementById('lib-zip-input').addEventListener('change', onLibraryZipImport);

    // ── 書き出し（画像・プロンプト） ──
    document.getElementById('export-close').addEventListener('click', () => {
      document.getElementById('export-modal').classList.add('hidden');
    });
    document.getElementById('btn-export-full').addEventListener('click',  () => Exporter.exportFullPNG());
    document.getElementById('btn-export-rough').addEventListener('click', () => Exporter.exportRoughPNG());
    document.getElementById('btn-export-lines').addEventListener('click', () => Exporter.exportLinePNG());
    document.getElementById('btn-export-txt').addEventListener('click',   () => Exporter.exportPromptTxt());
    document.getElementById('btn-export-json').addEventListener('click',  () => Exporter.exportPromptJSON());

    // ── プロジェクト保存（ローカルファイル） ──
    document.getElementById('btn-proj-save-local').addEventListener('click', saveProjectToFile);
    document.getElementById('proj-load-file-input').addEventListener('change', onProjectFileSelected);

    // ── Drive設定モーダル ──
    document.getElementById('drive-config-cancel').addEventListener('click', () => {
      document.getElementById('drive-config-modal').classList.add('hidden');
    });
    document.getElementById('drive-config-save').addEventListener('click', () => {
      const cid = document.getElementById('drive-client-id-input').value.trim();
      if (cid) DriveManager.setClientId(cid);
      document.getElementById('drive-config-modal').classList.add('hidden');
      updateDriveUI();
    });

    // ── Drive読み込みモーダル ──
    document.getElementById('drive-load-close').addEventListener('click', () => {
      document.getElementById('drive-load-modal').classList.add('hidden');
    });

    // ── プロンプト ──
    document.getElementById('prompt-close').addEventListener('click', saveAndClosePrompt);
    const pagePromptEl = document.getElementById('page-prompt-input');
    pagePromptEl.addEventListener('focus', () => { currentPromptTarget = pagePromptEl; });
    pagePromptEl.addEventListener('input', () => {
      PromptManager.setPagePrompt(pagePromptEl.value);
      markDirty();
    });
    document.getElementById('btn-add-panel').addEventListener('click', () => {
      PromptManager.addPanel();
      renderPanelList();
      markDirty();
    });
  }

  // ─── プライマリモード切替 ─────────────────────────────────────
  function setPrimaryMode(primary) {
    currentPrimary = primary;

    document.querySelectorAll('.primary-btn').forEach(b => {
      b.classList.toggle('active', b.dataset.primary === primary);
    });

    document.querySelectorAll('.sub-group').forEach(g => g.classList.add('hidden'));
    const subId = { line: 'sub-line', rough: 'sub-rough', annotation: 'sub-annotation', other: 'sub-other' }[primary];
    if (subId) document.getElementById(subId).classList.remove('hidden');

    const drawTools = document.getElementById('draw-tools');
    closeTextPanel(false);
    CanvasManager.setSelectedSegments([]);
    updateSelectionUI(0);

    switch (primary) {
      case 'line':
        InputManager.setMode('draw');
        document.getElementById('btn-select').classList.remove('active');
        drawTools.classList.add('hidden');
        showToast('線モード: タップ&ドラッグで線を引く');
        break;
      case 'rough':
        document.getElementById('btn-rough-pen').classList.add('active');
        document.getElementById('btn-rough-stamp').classList.remove('active');
        InputManager.setMode('rough');
        LayerManager.setCurrentLayer('rough');
        syncToolUI();
        drawTools.classList.remove('hidden');
        showToast('ラフ描画: 指でなぞって描く / 2本指でズーム&パン');
        break;
      case 'annotation':
        document.getElementById('btn-anno-pen').classList.add('active');
        document.getElementById('btn-anno-text').classList.remove('active');
        InputManager.setMode('annotation');
        LayerManager.setCurrentLayer('annotation');
        syncToolUI();
        drawTools.classList.remove('hidden');
        showToast('指示描画: 赤で指示を描く / 2本指でズーム&パン');
        break;
      case 'other':
        InputManager.setMode('select');
        drawTools.classList.add('hidden');
        showToast('ユーティリティ: 補助線・プロンプト・ライブラリ・書き出し');
        break;
    }
    CanvasManager.resize();
  }

  function activateSelectMode() {
    setPrimaryMode('line');
    InputManager.setMode('select');
    document.getElementById('btn-select').classList.add('active');
    showToast('選択モード: 線/テキスト/素材をタップして選択');
  }

  // ─── 削除処理 ────────────────────────────────────────────────
  function handleDelete() {
    const selTxtId = TextLayerManager.getSelected();
    if (selTxtId !== null) {
      const snap = TextLayerManager.serialize();
      UndoManager.push(() => { TextLayerManager.deserialize(snap); CanvasManager.render(); markDirty(); });
      TextLayerManager.remove(selTxtId);
      CanvasManager.render();
      markDirty();
      updateSelectionUI(0);
      return;
    }
    const selMatId = MaterialLayerManager.getSelected();
    if (selMatId !== null) {
      const snap = MaterialLayerManager.serialize();
      UndoManager.push(() => { MaterialLayerManager.deserialize(snap); CanvasManager.render(); markDirty(); });
      MaterialLayerManager.removePlacement(selMatId);
      CanvasManager.render();
      markDirty();
      updateSelectionUI(0);
      return;
    }
    const selSegs = CanvasManager.getSelectedSegments();
    if (selSegs.length > 0) {
      const snap = LineManager.snapshot();
      UndoManager.push(() => { LineManager.restore(snap); CanvasManager.render(); markDirty(); });
      const allSegs = LineManager.getAll();
      const lineIds = new Set(selSegs.map(id => allSegs.find(s => s.id === id)?.lineId).filter(Boolean));
      for (const lineId of lineIds) LineManager.deleteByLineId(lineId);
      CanvasManager.setSelectedSegments([]);
      updateSelectionUI(0);
      CanvasManager.render();
      markDirty();
    }
  }

  // ─── テキストパネル ──────────────────────────────────────────
  function openTextPanel(pagePos, textId, isAnnotation = false) {
    textPanelPagePos = pagePos;
    textPanelEditId  = textId;

    const field = document.getElementById('text-input-field');
    if (textId !== null) {
      const t = TextLayerManager.getById(textId);
      if (t) {
        textPanelOrigState = { text: t.text, fontSize: t.fontSize, color: t.color };
        field.value = t.text;
        _setTextSizeUI(t.fontSize);
        _setTextColorUI(t.color);
      }
    } else {
      textPanelOrigState = null;
      field.value = '';
      if (isAnnotation) _setTextColorUI('#cc0000');
    }

    TextLayerManager.setMarker(pagePos);
    document.getElementById('text-input-panel').classList.remove('hidden');
    setTimeout(() => field.focus(), 50);
    CanvasManager.render();
  }

  function updateTextPosition(pagePos) {
    textPanelPagePos = pagePos;
    TextLayerManager.setMarker(pagePos);
    CanvasManager.render();
  }

  function closeTextPanel(revert = false) {
    if (revert && textPanelEditId !== null && textPanelOrigState !== null) {
      TextLayerManager.update(textPanelEditId, textPanelOrigState);
      CanvasManager.render();
    }
    document.getElementById('text-input-panel').classList.add('hidden');
    TextLayerManager.clearMarker();
    textPanelPagePos   = null;
    textPanelEditId    = null;
    textPanelOrigState = null;
    CanvasManager.render();
  }

  function confirmText() {
    const text = document.getElementById('text-input-field').value;
    if (!text.trim()) { closeTextPanel(true); return; }

    if (textPanelEditId !== null) {
      const orig = textPanelOrigState;
      const id   = textPanelEditId;
      UndoManager.push(() => { TextLayerManager.update(id, orig); CanvasManager.render(); markDirty(); });
      TextLayerManager.update(textPanelEditId, { text, fontSize: textFontSize, color: textColor });
    } else if (textPanelPagePos) {
      const snap = TextLayerManager.serialize();
      UndoManager.push(() => { TextLayerManager.deserialize(snap); CanvasManager.render(); markDirty(); });
      TextLayerManager.add(text, textPanelPagePos.x, textPanelPagePos.y, textFontSize, textColor);
    }
    markDirty();
    textPanelOrigState = null;
    closeTextPanel(false);
    CanvasManager.render();
  }

  function _setTextSizeUI(fontSize) {
    textFontSize = fontSize;
    const slider  = document.getElementById('text-size-slider');
    const display = document.getElementById('text-size-display');
    if (slider) { slider.value = fontSize; display.textContent = fontSize; }
  }

  function _setTextColorUI(color) {
    textColor = color;
    document.querySelectorAll('.txt-color-btn').forEach(b => {
      b.classList.toggle('active', b.dataset.color === color);
    });
  }

  // ─── 描画ツールUI同期 ────────────────────────────────────────
  function syncToolUI() {
    const t = LayerManager.getTool();
    document.querySelectorAll('.color-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.color === t.color);
    });
    document.getElementById('btn-eraser').classList.toggle('active', t.isEraser);
  }

  // ─── ページタブ ──────────────────────────────────────────────
  function renderPageTabs() {
    const container = document.getElementById('page-tabs');
    container.innerHTML = '';
    const pages = PageManager.getPages();
    const curId = PageManager.getCurrentPageId();

    pages.forEach((p, i) => {
      const btn = document.createElement('button');
      btn.className = 'page-tab' + (p.id === curId ? ' active' : '');
      btn.textContent = `P${i + 1}`;

      let holdTimer = null;
      btn.addEventListener('pointerdown', () => {
        holdTimer = setTimeout(async () => {
          holdTimer = null;
          if (pages.length > 1 && confirm(`P${i + 1} を削除しますか？`)) {
            await PageManager.deletePage(p.id);
            renderPageTabs();
            renderPanelList();
            markDirty();
          }
        }, 600);
      });
      btn.addEventListener('pointerup', async () => {
        if (holdTimer !== null) {
          clearTimeout(holdTimer);
          holdTimer = null;
          if (p.id !== curId) {
            await PageManager.switchToPage(p.id);
            renderPageTabs();
            renderPanelList();
          }
        }
      });
      btn.addEventListener('pointercancel', () => {
        if (holdTimer !== null) { clearTimeout(holdTimer); holdTimer = null; }
      });

      container.appendChild(btn);
    });

    const addBtn = document.createElement('button');
    addBtn.className = 'page-tab-add';
    addBtn.textContent = '+';
    addBtn.title = 'ページ追加（長押しで削除）';
    addBtn.addEventListener('click', async () => {
      await PageManager.addPage();
      renderPageTabs();
      renderPanelList();
      markDirty();
    });
    container.appendChild(addBtn);
  }

  // ─── プロジェクト保存・読み込み ──────────────────────────────
  async function _buildProjectJSON() {
    PageManager.saveCurrentPage();
    return JSON.stringify({
      version: 1,
      savedAt: new Date().toISOString(),
      pages: PageManager.serializeAll()
    });
  }

  async function _loadProjectJSON(jsonStr) {
    const data = JSON.parse(jsonStr);
    if (!data.version || !data.pages) throw new Error('無効なプロジェクトファイルです');
    await PageManager.deserializeAll(data.pages);
    renderPageTabs();
    renderPanelList();
    CanvasManager.render();
    markDirty();
  }

  // ローカルファイルに保存
  async function saveProjectToFile() {
    try {
      const json = await _buildProjectJSON();
      const blob = new Blob([json], { type: 'application/json' });
      const link = document.createElement('a');
      link.download = `yonema-${_ts()}.json`;
      link.href = URL.createObjectURL(blob);
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 10000);
      showToast('プロジェクトをファイルに保存しました');
    } catch (e) {
      console.error('saveProjectToFile error:', e);
      alert('保存に失敗しました: ' + e.message);
    }
  }

  // ローカルファイルから読み込み
  async function onProjectFileSelected(e) {
    const file = e.target.files[0];
    if (!file) return;
    e.target.value = '';
    if (!confirm('現在のプロジェクトを破棄して読み込みますか？')) return;
    try {
      const text = await file.text();
      await _loadProjectJSON(text);
      showToast('プロジェクトを読み込みました');
    } catch (err) {
      console.error('Project load error:', err);
      alert('読み込みに失敗しました: ' + err.message);
    }
  }

  // ─── Google Drive UI ─────────────────────────────────────────
  function updateDriveUI() {
    const area = document.getElementById('drive-auth-area');
    if (!area) return;
    area.innerHTML = '';

    const _btn = (id, label, handler) => {
      const b = document.createElement('button');
      b.id = id; b.textContent = label;
      b.addEventListener('click', handler);
      area.appendChild(b);
    };

    if (!DriveManager.isConfigured()) {
      _btn('btn-drive-config', '⚙️ Drive設定（ClientID入力）', openDriveConfig);
    } else if (!DriveManager.isSignedIn()) {
      _btn('btn-drive-signin', '🔑 Driveにサインイン', () => DriveManager.signIn(updateDriveUI));
      _btn('btn-drive-config2', '⚙️ Drive設定変更', openDriveConfig);
    } else {
      _btn('btn-drive-save',   '☁️ Driveに保存',     driveSave);
      _btn('btn-drive-load',   '📥 Driveから読み込み', openDriveLoadModal);
      _btn('btn-drive-signout','🔓 サインアウト',      () => { DriveManager.signOut(); updateDriveUI(); });
    }
  }

  function openDriveConfig() {
    document.getElementById('drive-client-id-input').value = DriveManager.getClientId();
    document.getElementById('drive-config-modal').classList.remove('hidden');
  }

  async function driveSave() {
    const name = prompt('プロジェクト名（拡張子なし）', 'yonema-project');
    if (!name) return;
    const filename = name.endsWith('.json') ? name : name + '.json';
    try {
      showToast('Driveに保存中...');
      const json = await _buildProjectJSON();
      await DriveManager.saveProject(filename, json);
      showToast(`「${filename}」をDriveに保存しました`);
    } catch (e) {
      console.error('Drive save error:', e);
      alert('Drive保存に失敗しました: ' + e.message);
    }
  }

  async function openDriveLoadModal() {
    const list = document.getElementById('drive-file-list');
    list.innerHTML = '<p style="color:#aaa;font-size:13px;padding:12px 0;">読み込み中...</p>';
    document.getElementById('drive-load-modal').classList.remove('hidden');

    try {
      const files = await DriveManager.listFiles();
      list.innerHTML = '';
      if (files.length === 0) {
        list.innerHTML = '<p style="color:#888;font-size:13px;padding:12px 0;">保存済みファイルがありません</p>';
        return;
      }
      for (const f of files) {
        const row = document.createElement('div');
        row.className = 'drive-file-row';
        const date = new Date(f.modifiedTime).toLocaleString('ja-JP');
        row.innerHTML = `
          <div class="drive-file-info">
            <span class="drive-file-name">${f.name}</span>
            <span class="drive-file-date">${date}</span>
          </div>
          <button class="drive-file-load-btn">読み込む</button>
        `;
        row.querySelector('.drive-file-load-btn').addEventListener('click', async () => {
          if (!confirm(`「${f.name}」を読み込みます。現在のプロジェクトは上書きされます。`)) return;
          try {
            showToast('読み込み中...');
            const jsonStr = await DriveManager.loadProject(f.id);
            await _loadProjectJSON(jsonStr);
            document.getElementById('drive-load-modal').classList.add('hidden');
            showToast(`「${f.name}」を読み込みました`);
          } catch (err) {
            console.error('Drive load error:', err);
            alert('読み込みに失敗しました: ' + err.message);
          }
        });
        list.appendChild(row);
      }
    } catch (e) {
      console.error('Drive listFiles error:', e);
      list.innerHTML = `<p style="color:#f66;font-size:13px;padding:12px 0;">エラー: ${e.message}</p>`;
    }
  }

  // ─── トースト通知 ────────────────────────────────────────────
  let _toastTimer = null;
  function showToast(text) {
    const toast = document.getElementById('status-toast');
    if (!toast) return;
    toast.textContent = text;
    toast.classList.add('show');
    if (_toastTimer) clearTimeout(_toastTimer);
    _toastTimer = setTimeout(() => toast.classList.remove('show'), 2200);
  }

  // updateStatus は showToast の別名（input.js 等から呼ばれる）
  function updateStatus(text) { showToast(text); }

  // ─── プロンプトモーダル ──────────────────────────────────────
  function openPromptModal() {
    document.getElementById('page-prompt-input').value = PromptManager.getPagePrompt();
    renderPanelList();
    document.getElementById('prompt-modal').classList.remove('hidden');
  }

  function saveAndClosePrompt() {
    PromptManager.setPagePrompt(document.getElementById('page-prompt-input').value);
    markDirty();
    document.getElementById('prompt-modal').classList.add('hidden');
  }

  function renderPanelList() {
    const list = document.getElementById('panel-list');
    list.innerHTML = '';
    for (const panel of PromptManager.getPanels()) {
      const div = document.createElement('div');
      div.className = 'panel-item';
      div.innerHTML = `
        <div class="panel-item-header">
          <span>${panel.name}</span>
          <button class="panel-delete-btn" data-id="${panel.id}" title="削除">✕</button>
        </div>
        <textarea rows="3" placeholder="例: a girl sitting at a desk, close-up, from above..."
          data-panel-id="${panel.id}">${panel.text}</textarea>
      `;
      const ta = div.querySelector('textarea');
      ta.addEventListener('focus', () => { currentPromptTarget = ta; });
      ta.addEventListener('input', () => {
        PromptManager.setPanelText(panel.id, ta.value);
        markDirty();
      });
      div.querySelector('.panel-delete-btn').addEventListener('click', () => {
        PromptManager.removePanel(panel.id);
        renderPanelList();
        markDirty();
      });
      list.appendChild(div);
    }
    if (PromptManager.getPanels().length === 0) {
      list.innerHTML = '<p style="font-size:12px;color:#888;padding:8px 0;">コマがありません。「＋ コマ追加」で追加してください。</p>';
    }
  }

  // ─── 構図テンプレートチップ ──────────────────────────────────
  function buildTemplateChips() {
    const templates = PromptManager.getTemplates();
    const map = { angle: 'tpl-angle', shot: 'tpl-shot', lens: 'tpl-lens' };
    for (const [cat, containerId] of Object.entries(map)) {
      const container = document.getElementById(containerId);
      if (!container) continue;
      for (const tpl of templates[cat]) {
        const btn = document.createElement('button');
        btn.className = 'tpl-chip';
        btn.innerHTML = `<span class="chip-ja">${tpl.ja}</span><span class="chip-en">${tpl.en}</span>`;
        btn.addEventListener('click', () => insertTemplate(tpl.en));
        container.appendChild(btn);
      }
    }
  }

  function insertTemplate(text) {
    if (!currentPromptTarget) currentPromptTarget = document.getElementById('page-prompt-input');
    const el = currentPromptTarget;
    const start  = el.selectionStart;
    const before = el.value.slice(0, start);
    const after  = el.value.slice(el.selectionEnd);
    const insert = (before.length > 0 && !before.endsWith(', ') && !before.endsWith(',')) ? ', ' + text : text;
    el.value = before + insert + after;
    el.selectionStart = el.selectionEnd = start + insert.length;
    el.dispatchEvent(new Event('input'));
    el.focus();
  }

  // ─── ライブラリモーダル ──────────────────────────────────────
  function openLibraryModal() {
    renderLibraryGrid();
    document.getElementById('library-modal').classList.remove('hidden');
  }

  function closeLibraryModal() {
    document.getElementById('library-modal').classList.add('hidden');
  }

  function buildLibraryCategoryBtns() {
    const container = document.getElementById('lib-categories');
    const allCats   = ['all', ...LibraryManager.getCategories()];
    const labels    = { all: 'すべて' };
    container.innerHTML = '';
    for (const cat of allCats) {
      const btn = document.createElement('button');
      btn.className = 'lib-cat-btn' + (cat === currentLibCat ? ' active' : '');
      btn.textContent = labels[cat] || cat;
      btn.addEventListener('click', () => {
        currentLibCat = cat;
        container.querySelectorAll('.lib-cat-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        renderLibraryGrid();
      });
      container.appendChild(btn);
    }
    const sel = document.getElementById('lib-upload-category');
    sel.innerHTML = '';
    for (const cat of LibraryManager.getCategories()) {
      const opt = document.createElement('option');
      opt.value = cat; opt.textContent = cat;
      sel.appendChild(opt);
    }
  }

  function renderLibraryGrid() {
    const grid = document.getElementById('lib-grid');
    grid.innerHTML = '';
    const mats = LibraryManager.getByCategory(currentLibCat);
    if (mats.length === 0) {
      grid.innerHTML = '<p class="lib-empty">素材がありません。「＋ 素材を追加」からアップロードしてください。</p>';
      return;
    }
    for (const mat of mats) {
      const item = document.createElement('div');
      item.className = 'lib-item';
      const img = document.createElement('img');
      img.className = 'lib-item-img'; img.src = mat.dataURL; img.alt = mat.name;
      const name = document.createElement('div');
      name.className = 'lib-item-name'; name.textContent = mat.name;
      const actions = document.createElement('div');
      actions.className = 'lib-item-actions';
      const placeBtn = document.createElement('button');
      placeBtn.className = 'lib-place-btn'; placeBtn.textContent = '配置';
      placeBtn.addEventListener('click', () => placeMaterial(mat.id));
      const delBtn = document.createElement('button');
      delBtn.className = 'lib-del-btn'; delBtn.textContent = '✕';
      delBtn.addEventListener('click', async () => {
        if (confirm(`「${mat.name}」を削除しますか？`)) {
          await LibraryManager.remove(mat.id);
          renderLibraryGrid();
        }
      });
      actions.appendChild(placeBtn);
      actions.appendChild(delBtn);
      item.appendChild(img); item.appendChild(name); item.appendChild(actions);
      grid.appendChild(item);
    }
  }

  function placeMaterial(materialId) {
    const c    = document.getElementById('main-canvas');
    const rect = c.getBoundingClientRect();
    const center = Viewport.screenToPage(rect.width / 2, rect.height / 2);
    const ps   = Viewport.getPageSize();
    const snap = MaterialLayerManager.serialize();
    UndoManager.push(() => { MaterialLayerManager.deserialize(snap); CanvasManager.render(); markDirty(); });
    MaterialLayerManager.addPlacement(materialId,
      Math.max(0, Math.min(ps.width,  center.x)),
      Math.max(0, Math.min(ps.height, center.y)));
    CanvasManager.render();
    markDirty();
    closeLibraryModal();
    activateSelectMode();
  }

  async function onLibraryFilesSelected(e) {
    const files = [...e.target.files];
    if (files.length === 0) return;
    e.target.value = '';
    const category = document.getElementById('lib-upload-category').value;
    const rmWhite  = document.getElementById('lib-remove-white').checked;
    const label    = document.querySelector('.lib-file-label');
    const origNode = label.childNodes[0];
    const origText = origNode?.textContent || '';
    if (origNode) origNode.textContent = '処理中...';
    try {
      await LibraryManager.addFiles(files, category, rmWhite);
      renderLibraryGrid();
    } catch (err) {
      console.error('Upload error:', err);
      alert('ファイルの処理中にエラーが発生しました。');
    } finally {
      if (origNode) origNode.textContent = origText;
    }
  }

  async function onLibraryZipImport(e) {
    const file = e.target.files[0];
    if (!file) return;
    e.target.value = '';
    try {
      const count = await LibraryManager.importZip(file);
      buildLibraryCategoryBtns();
      renderLibraryGrid();
      alert(`${count} 件の素材をインポートしました。`);
    } catch (err) {
      console.error('ZIP import error:', err);
      alert('ZIPの読み込みに失敗しました: ' + err.message);
    }
  }

  // ─── 角度調整 ────────────────────────────────────────────────
  function openAngleModal() {
    const segId = CanvasManager.getSelectedSegment();
    if (segId === null) { alert('まず選択ボタンをONにして線を選んでください'); return; }
    const seg = LineManager.getAll().find(s => s.id === segId);
    if (!seg) return;
    angleModalOriginalSeg = { start: { ...seg.start }, end: { ...seg.end } };
    const angle = Math.round(Math.atan2(seg.end.y - seg.start.y, seg.end.x - seg.start.x) * 180 / Math.PI);
    document.getElementById('angle-input').value  = angle;
    document.getElementById('angle-slider').value = angle;
    document.getElementById('angle-modal').classList.remove('hidden');
  }

  function previewAngle(angleDeg) {
    const segId = CanvasManager.getSelectedSegment();
    if (segId === null || !angleModalOriginalSeg) return;
    const orig = angleModalOriginalSeg;
    const length = Math.hypot(orig.end.x - orig.start.x, orig.end.y - orig.start.y);
    const rad = angleDeg * Math.PI / 180;
    LineManager.updateSegment(segId, { end: { x: orig.start.x + Math.cos(rad) * length, y: orig.start.y + Math.sin(rad) * length } });
    CanvasManager.render();
  }

  function closeAngleModal() { document.getElementById('angle-modal').classList.add('hidden'); }

  function cancelAngle() {
    const segId = CanvasManager.getSelectedSegment();
    if (segId !== null && angleModalOriginalSeg) {
      LineManager.updateSegment(segId, { end: angleModalOriginalSeg.end });
      CanvasManager.render();
    }
    angleModalOriginalSeg = null;
    closeAngleModal();
  }

  function applyAngle() {
    if (angleModalOriginalSeg) {
      const segId = CanvasManager.getSelectedSegment();
      const orig  = angleModalOriginalSeg;
      UndoManager.push(() => {
        if (segId !== null) LineManager.updateSegment(segId, { end: orig.end });
        CanvasManager.render(); markDirty();
      });
    }
    angleModalOriginalSeg = null;
    markDirty();
    closeAngleModal();
  }

  // ─── 2線間分割 ───────────────────────────────────────────────
  function openDivideModal() {
    document.getElementById('divide-count').value = '3';
    document.getElementById('divide-modal').classList.remove('hidden');
  }

  function closeDivideModal() { document.getElementById('divide-modal').classList.add('hidden'); }

  function applyDivide() {
    const selSegs = CanvasManager.getSelectedSegments();
    if (selSegs.length !== 2) { closeDivideModal(); return; }
    const count = parseInt(document.getElementById('divide-count').value, 10);
    if (isNaN(count) || count < 2 || count > 20) { alert('2〜20の数値を入力してください'); return; }
    const allSegs = LineManager.getAll();
    const s1 = allSegs.find(s => s.id === selSegs[0]);
    const s2 = allSegs.find(s => s.id === selSegs[1]);
    if (!s1 || !s2) { closeDivideModal(); return; }
    const snap = LineManager.snapshot();
    UndoManager.push(() => { LineManager.restore(snap); CanvasManager.render(); markDirty(); });
    LineManager.addDivisionLines(s1.lineId, s2.lineId, count);
    CanvasManager.setSelectedSegments([]);
    updateSelectionUI(0);
    CanvasManager.render();
    markDirty();
    closeDivideModal();
  }

  // ─── 選択UI更新 ──────────────────────────────────────────────
  function updateSelectionUI(lineCount) {
    const hasText = TextLayerManager.getSelected() !== null;
    const hasMat  = MaterialLayerManager.getSelected() !== null;
    const delBtn  = document.getElementById('btn-delete');
    if (delBtn) delBtn.disabled = lineCount === 0 && !hasMat && !hasText;
    const divBtn  = document.getElementById('btn-divide');
    if (divBtn) divBtn.disabled = lineCount !== 2;
    if (InputManager.getMode() === 'select') {
      if (hasText)         showToast('テキスト選択中 ▶ ドラッグで移動 / タップで編集 / 削除ボタンで消去');
      else if (hasMat)     showToast('素材選択中 ▶ ドラッグで移動 / 青●でリサイズ / 削除ボタンで消去');
      else if (lineCount === 1) showToast('1本選択中 ▶ 端点の🟡丸をドラッグで延長 / もう1本タップで2本選択');
      else if (lineCount === 2) showToast('2本選択中 ▶ ✂️分割ボタンで等分割できます');
    }
  }

  // ─── 自動保存 ────────────────────────────────────────────────
  function markDirty() {
    dirty = true;
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(saveNow, 1500);
  }

  async function saveNow() {
    if (!dirty) return;
    dirty = false;
    try {
      PageManager.saveCurrentPage();
      await Storage.savePage({
        id: 'project',
        pages: PageManager.serializeAll(),
        updatedAt: Date.now()
      });
    } catch (e) {
      console.error('Save error:', e);
      dirty = true;
    }
  }

  function _ts() {
    return new Date().toISOString().slice(0, 16).replace(/[T:]/g, '-');
  }

  return {
    init,
    markDirty,
    updateSelectionUI,
    updateStatus,
    showToast,
    openTextPanel,
    updateTextPosition,
    renderPageTabs
  };
})();

// アプリ起動
App.init();
