// IndexedDBによるデータ永続化
const Storage = (() => {
  const DB_NAME    = 'MangaNameTool';
  const DB_VERSION = 2;
  const STORE_PAGES   = 'pages';
  const STORE_LIBRARY = 'library';
  let db = null;

  function open() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onerror = () => reject(req.error);
      req.onsuccess = () => {
        db = req.result;
        resolve(db);
      };
      req.onupgradeneeded = (e) => {
        const database = e.target.result;
        if (!database.objectStoreNames.contains(STORE_PAGES)) {
          database.createObjectStore(STORE_PAGES, { keyPath: 'id' });
        }
        if (!database.objectStoreNames.contains(STORE_LIBRARY)) {
          database.createObjectStore(STORE_LIBRARY, { keyPath: 'id' });
        }
      };
    });
  }

  function savePage(pageData) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_PAGES, 'readwrite');
      const store = tx.objectStore(STORE_PAGES);
      const req = store.put(pageData);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  }

  function loadPage(id) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_PAGES, 'readonly');
      const store = tx.objectStore(STORE_PAGES);
      const req = store.get(id);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  function saveLibrary(data) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_LIBRARY, 'readwrite');
      const store = tx.objectStore(STORE_LIBRARY);
      const req = store.put(data);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  }

  function loadLibrary() {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_LIBRARY, 'readonly');
      const store = tx.objectStore(STORE_LIBRARY);
      const req = store.get('singleton');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  return { open, savePage, loadPage, saveLibrary, loadLibrary };
})();
