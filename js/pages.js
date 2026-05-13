// 複数ページ管理
const PageManager = (() => {
  let pages = [];
  let currentPageId = null;
  let nextPageId = 1;

  function _newPage() {
    return { id: nextPageId++, lines: null, layers: null, texts: null, materials: null, prompts: null };
  }

  function getPages()        { return pages; }
  function getCurrentPageId(){ return currentPageId; }

  function _currentPage() {
    return pages.find(p => p.id === currentPageId) || null;
  }

  // 現在の描画状態をページオブジェクトに保存
  function saveCurrentPage() {
    const p = _currentPage();
    if (!p) return;
    p.lines     = LineManager.serialize();
    p.layers    = LayerManager.serialize();
    p.texts     = TextLayerManager.serialize();
    p.materials = MaterialLayerManager.serialize();
    p.prompts   = PromptManager.serialize();
  }

  // ページデータを各マネージャに復元（非同期: レイヤー画像ロード待ち）
  async function _loadPage(page) {
    LineManager.clear();
    TextLayerManager.clear();
    MaterialLayerManager.clear();
    UndoManager.clear();
    if (page.lines)     LineManager.deserialize(page.lines);
    if (page.texts)     TextLayerManager.deserialize(page.texts);
    if (page.materials) MaterialLayerManager.deserialize(page.materials);
    if (page.prompts)   PromptManager.deserialize(page.prompts);
    await LayerManager.deserializeAsync(page.layers);
  }

  // 初期化: ページが0件なら1ページ作成
  function init() {
    if (pages.length === 0) {
      const p = _newPage();
      pages.push(p);
      currentPageId = p.id;
    }
  }

  // ページ切替
  async function switchToPage(id) {
    if (id === currentPageId) return;
    saveCurrentPage();
    const page = pages.find(p => p.id === id);
    if (!page) return;
    currentPageId = id;
    await _loadPage(page);
    CanvasManager.render();
  }

  // ページ追加
  async function addPage() {
    saveCurrentPage();
    const p = _newPage();
    pages.push(p);
    currentPageId = p.id;
    await _loadPage(p);
    CanvasManager.render();
    return p.id;
  }

  // ページ削除（最後の1ページは削除不可）
  async function deletePage(id) {
    if (pages.length <= 1) return false;
    const idx = pages.findIndex(p => p.id === id);
    if (idx < 0) return false;
    const wasCurrent = id === currentPageId;
    pages.splice(idx, 1);
    if (wasCurrent) {
      const target = pages[Math.min(idx, pages.length - 1)];
      currentPageId = target.id;
      await _loadPage(target);
      CanvasManager.render();
    }
    return true;
  }

  // 全ページをシリアライズ（保存用）
  function serializeAll() {
    saveCurrentPage();
    return {
      pages: pages.map(p => ({ ...p })),
      currentPageId,
      nextPageId
    };
  }

  // 全ページをデシリアライズ（読み込み用）
  async function deserializeAll(data) {
    pages      = (data.pages || []).map(p => ({ ...p }));
    nextPageId = data.nextPageId || (pages.length + 1);
    if (pages.length === 0) {
      const p = _newPage();
      pages.push(p);
    }
    const targetId   = data.currentPageId || pages[0].id;
    const targetPage = pages.find(p => p.id === targetId) || pages[0];
    currentPageId    = targetPage.id;
    await _loadPage(targetPage);
  }

  return {
    init, getPages, getCurrentPageId,
    saveCurrentPage, switchToPage, addPage, deletePage,
    serializeAll, deserializeAll
  };
})();
