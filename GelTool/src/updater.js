// Silent Static GitHub Auto-Update Checker (ChenSTeam/Some_tools — versions.json)
// 基于 GitHub 静态 versions.json 的静默自动查更新模块（纯前端、离线零报错、多镜像回退）

const AutoUpdater = (() => {
  const TOOL_ID = 'GelTool';
  const REPO_URL = 'https://github.com/ChenSTeam/Some_tools';
  const SKIP_KEY = 'geltool_skip_update_ver';
  const FETCH_TIMEOUT_MS = 4500;

  // Ordered static manifest endpoints (all CORS-enabled for file:// and https://)
  const MANIFEST_URLS = [
    'https://raw.githubusercontent.com/ChenSTeam/Some_tools/main/versions.json',
    'https://cdn.jsdelivr.net/gh/ChenSTeam/Some_tools@main/versions.json',
    'https://chensteam.github.io/Some_tools/versions.json'
  ];

  let lastResult = null;
  let checking = false;

  function parseSemver(verStr) {
    const clean = String(verStr || '0.0.0').trim().replace(/^v/i, '').split('-')[0];
    const parts = clean.split('.').map(n => parseInt(n, 10) || 0);
    return [parts[0] || 0, parts[1] || 0, parts[2] || 0];
  }

  // Returns >0 if a > b, <0 if a < b, 0 if equal
  function compareSemver(a, b) {
    const pa = parseSemver(a), pb = parseSemver(b);
    for (let i = 0; i < 3; i++) {
      if (pa[i] !== pb[i]) return pa[i] - pb[i];
    }
    return 0;
  }

  function formatVer(v) {
    const s = String(v || '').trim();
    if (!s) return '';
    return s.startsWith('v') || s.startsWith('V') ? 'v' + s.slice(1) : 'v' + s;
  }

  async function fetchJsonWithTimeout(url, timeoutMs) {
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs) : null;
    try {
      const res = await fetch(url, {
        method: 'GET',
        cache: 'no-store',
        signal: ctrl ? ctrl.signal : undefined
      });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return await res.json();
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  function getSkippedVersion() {
    try { return localStorage.getItem(SKIP_KEY) || ''; } catch { return ''; }
  }

  function setSkippedVersion(ver) {
    try {
      if (ver) localStorage.setItem(SKIP_KEY, formatVer(ver));
      else localStorage.removeItem(SKIP_KEY);
    } catch {}
  }

  async function check(opts = {}) {
    const silent = !!opts.silent;
    const localVer = formatVer(typeof GELTOOL_VERSION !== 'undefined' ? GELTOOL_VERSION : 'v1.0.0');

    if (silent && typeof navigator !== 'undefined' && navigator.onLine === false) {
      return { status: 'offline', localVer };
    }
    if (checking && lastResult) return lastResult;
    checking = true;

    const bust = opts.force ? Date.now() : Math.floor(Date.now() / 60000);
    let data = null;
    let sourceUrl = '';
    for (const base of MANIFEST_URLS) {
      try {
        const json = await fetchJsonWithTimeout(`${base}?t=${bust}`, FETCH_TIMEOUT_MS);
        if (json && json.tools && json.tools[TOOL_ID]) {
          data = json.tools[TOOL_ID];
          sourceUrl = base;
          break;
        }
      } catch {
        // Silently try next mirror
      }
    }
    checking = false;

    if (!data || !data.version) {
      lastResult = { status: 'offline', localVer, repoUrl: REPO_URL };
      return lastResult;
    }

    const remoteVer = formatVer(data.version);
    const hasUpdate = compareSemver(remoteVer, localVer) > 0;
    const skipped = getSkippedVersion() === remoteVer;

    lastResult = {
      status: hasUpdate ? 'update' : 'latest',
      localVer,
      remoteVer,
      hasUpdate,
      skipped,
      releasedAt: data.releasedAt || '',
      notes: data.notes || {},
      downloadUrl: data.downloadUrl || `https://raw.githubusercontent.com/ChenSTeam/Some_tools/main/${TOOL_ID}/${TOOL_ID}.html`,
      cdnDownloadUrl: data.cdnDownloadUrl || `https://cdn.jsdelivr.net/gh/ChenSTeam/Some_tools@main/${TOOL_ID}/${TOOL_ID}.html`,
      pageUrl: data.pageUrl || `${REPO_URL}/blob/main/${TOOL_ID}/${TOOL_ID}.html`,
      repoUrl: data.repoUrl || REPO_URL,
      sourceUrl
    };
    return lastResult;
  }

  // Download latest standalone HTML directly; fallback to opening GitHub file page
  async function downloadLatest(info) {
    const urls = [info?.downloadUrl, info?.cdnDownloadUrl].filter(Boolean);
    for (const url of urls) {
      try {
        const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
        const timer = ctrl ? setTimeout(() => ctrl.abort(), 12000) : null;
        let res;
        try {
          res = await fetch(`${url}?t=${Date.now()}`, { cache: 'no-store', signal: ctrl ? ctrl.signal : undefined });
        } finally {
          if (timer) clearTimeout(timer);
        }
        if (!res.ok) continue;
        const htmlText = await res.text();
        if (!htmlText || !htmlText.includes('<!DOCTYPE html>')) continue;
        const blob = new Blob([htmlText], { type: 'text/html;charset=utf-8' });
        const objUrl = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = objUrl;
        a.download = `${TOOL_ID}.html`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(objUrl), 2500);
        return true;
      } catch {
        // Fallback to next URL
      }
    }
    window.open(info?.pageUrl || REPO_URL, '_blank', 'noopener');
    return false;
  }

  function getLastResult() { return lastResult; }

  return {
    TOOL_ID, REPO_URL, parseSemver, compareSemver, formatVer,
    check, downloadLatest, getLastResult, getSkippedVersion, setSkippedVersion
  };
})();
