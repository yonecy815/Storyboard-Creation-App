// プロンプト管理（ページ共通・コマごと・構図テンプレート）
const PromptManager = (() => {
  let pagePrompt = '';
  let panels = [];       // [{ id, name, text }]
  let nextPanelId = 1;

  // ─── ページ共通プロンプト ─────────────────────────────────────
  function setPagePrompt(text) { pagePrompt = text; }
  function getPagePrompt() { return pagePrompt; }

  // ─── コマ管理 ─────────────────────────────────────────────────
  function addPanel() {
    const p = { id: nextPanelId++, name: `コマ ${panels.length + 1}`, text: '' };
    panels.push(p);
    return p;
  }

  function removePanel(id) {
    panels = panels.filter(p => p.id !== id);
  }

  function setPanelText(id, text) {
    const p = panels.find(p => p.id === id);
    if (p) p.text = text;
  }

  function getPanels() { return panels; }

  // ─── 構図テンプレート ─────────────────────────────────────────
  const TEMPLATES = {
    angle: [
      { en: 'from above',         ja: '俯瞰' },
      { en: 'from below',         ja: '煽り' },
      { en: "bird's eye view",    ja: '鳥瞰' },
      { en: "worm's eye view",    ja: '虫の目' },
      { en: 'dutch angle',        ja: 'ダッチ角' },
      { en: 'from behind',        ja: '後方視点' },
      { en: 'three-quarter view', ja: '斜め正面' },
      { en: 'profile view',       ja: '横顔' },
    ],
    shot: [
      { en: 'extreme close-up', ja: '超アップ' },
      { en: 'close-up',         ja: 'アップ' },
      { en: 'medium shot',      ja: 'バストアップ' },
      { en: 'cowboy shot',      ja: 'ウエスト' },
      { en: 'full body shot',   ja: '全身' },
      { en: 'wide shot',        ja: 'ワイド' },
      { en: 'extreme wide shot',ja: '超ワイド' },
    ],
    lens: [
      { en: 'telephoto lens compression', ja: '望遠' },
      { en: 'wide angle lens distortion', ja: '広角' },
      { en: 'fish eye lens',              ja: '魚眼' },
      { en: 'shallow depth of field',     ja: '浅いピント' },
    ]
  };

  function getTemplates() { return TEMPLATES; }

  // ─── エクスポート ─────────────────────────────────────────────
  function buildExportText() {
    const lines = [];
    lines.push('=== ページ共通プロンプト ===');
    lines.push(pagePrompt || '(なし)');
    lines.push('');
    if (panels.length === 0) {
      lines.push('=== コマなし ===');
    } else {
      for (const p of panels) {
        lines.push(`=== ${p.name} ===`);
        lines.push(p.text || '(なし)');
        lines.push('');
      }
    }
    return lines.join('\n');
  }

  function buildExportJSON() {
    return JSON.stringify({
      pagePrompt,
      panels: panels.map(p => ({ id: p.id, name: p.name, prompt: p.text }))
    }, null, 2);
  }

  // ─── シリアライズ ─────────────────────────────────────────────
  function serialize() {
    return { pagePrompt, panels: [...panels], nextPanelId };
  }

  function deserialize(data) {
    if (!data) return;
    pagePrompt  = data.pagePrompt  || '';
    panels      = data.panels      || [];
    nextPanelId = data.nextPanelId || 1;
  }

  return {
    setPagePrompt, getPagePrompt,
    addPanel, removePanel, setPanelText, getPanels,
    getTemplates,
    buildExportText, buildExportJSON,
    serialize, deserialize
  };
})();
