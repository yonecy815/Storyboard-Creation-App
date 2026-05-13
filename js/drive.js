// Google Drive 連携（OAuth 2.0 / Drive API v3）
const DriveManager = (() => {
  const SCOPES     = 'https://www.googleapis.com/auth/drive.file';
  const APP_FOLDER = 'YONEMAネーム';
  const MIME_JSON  = 'application/json';

  let tokenClient  = null;
  let accessToken  = null;
  let _onAuthChange = null;

  // ─── 設定 ────────────────────────────────────────────────────
  function getClientId()   { return localStorage.getItem('drive_client_id') || ''; }
  function setClientId(id) { localStorage.setItem('drive_client_id', id.trim()); }
  function isConfigured()  { return !!getClientId(); }
  function isSignedIn()    { return !!accessToken; }
  function setOnAuthChange(fn) { _onAuthChange = fn; }

  // ─── 認証 ────────────────────────────────────────────────────
  function signIn(callback) {
    const cid = getClientId();
    if (!cid) {
      alert('ClientIDが未設定です。書き出し画面の「Drive設定」から入力してください。');
      return;
    }
    if (!window.google?.accounts?.oauth2) {
      alert('Google APIの読み込みに失敗しました。ネット接続を確認してリロードしてください。');
      return;
    }
    tokenClient = google.accounts.oauth2.initTokenClient({
      client_id: cid,
      scope: SCOPES,
      callback(resp) {
        if (resp.error) { console.error('Drive signIn error:', resp); return; }
        accessToken = resp.access_token;
        _onAuthChange?.();
        callback?.();
      }
    });
    // '' = すでにログイン済みなら同意画面をスキップ
    tokenClient.requestAccessToken({ prompt: '' });
  }

  function signOut() {
    if (accessToken) {
      google.accounts.oauth2.revoke(accessToken, () => {});
      accessToken = null;
    }
    _onAuthChange?.();
  }

  // ─── API 呼び出し共通 ─────────────────────────────────────────
  async function _fetch(url, opts = {}) {
    const resp = await fetch(url, {
      ...opts,
      headers: { 'Authorization': `Bearer ${accessToken}`, ...opts.headers }
    });
    if (!resp.ok) {
      const msg = await resp.text().catch(() => resp.statusText);
      throw new Error(`Drive API ${resp.status}: ${msg}`);
    }
    return resp;
  }

  // ─── アプリ専用フォルダの取得または作成 ─────────────────────
  async function _getFolderId() {
    const q = `name='${APP_FOLDER}' and mimeType='application/vnd.google-apps.folder' and trashed=false`;
    const r = await _fetch(
      `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}&fields=files(id)&spaces=drive`
    );
    const d = await r.json();
    if (d.files?.length) return d.files[0].id;

    const cr = await _fetch('https://www.googleapis.com/drive/v3/files', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: APP_FOLDER, mimeType: 'application/vnd.google-apps.folder' })
    });
    const folder = await cr.json();
    return folder.id;
  }

  // ─── ファイル一覧取得 ────────────────────────────────────────
  async function listFiles() {
    if (!accessToken) return [];
    try {
      const fid = await _getFolderId();
      const q   = `'${fid}' in parents and mimeType='${MIME_JSON}' and trashed=false`;
      const r   = await _fetch(
        `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}&fields=files(id,name,modifiedTime)&orderBy=modifiedTime%20desc&spaces=drive`
      );
      const d = await r.json();
      return d.files || [];
    } catch (e) {
      console.error('listFiles error:', e);
      return [];
    }
  }

  // ─── プロジェクト保存 ────────────────────────────────────────
  async function saveProject(filename, jsonStr) {
    if (!accessToken) throw new Error('サインインしていません');
    const fid  = await _getFolderId();
    const q    = `name='${filename}' and '${fid}' in parents and trashed=false`;
    const lr   = await _fetch(
      `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}&fields=files(id)&spaces=drive`
    );
    const ld   = await lr.json();
    const blob = new Blob([jsonStr], { type: MIME_JSON });

    const form = new FormData();
    if (ld.files?.length) {
      // 既存ファイルを更新
      const fileId = ld.files[0].id;
      form.append('metadata', new Blob([JSON.stringify({ name: filename })], { type: 'application/json' }));
      form.append('file', blob);
      await _fetch(
        `https://www.googleapis.com/upload/drive/v3/files/${fileId}?uploadType=multipart`,
        { method: 'PATCH', body: form }
      );
      return fileId;
    } else {
      // 新規作成
      form.append('metadata', new Blob([JSON.stringify({ name: filename, parents: [fid] })], { type: 'application/json' }));
      form.append('file', blob);
      const cr = await _fetch(
        'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart',
        { method: 'POST', body: form }
      );
      const d = await cr.json();
      return d.id;
    }
  }

  // ─── プロジェクト読み込み ────────────────────────────────────
  async function loadProject(fileId) {
    if (!accessToken) throw new Error('サインインしていません');
    const r = await _fetch(`https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`);
    return r.text();
  }

  return {
    getClientId, setClientId, isConfigured, isSignedIn, setOnAuthChange,
    signIn, signOut,
    listFiles, saveProject, loadProject
  };
})();
