// Silent Static GitHub Auto-Update Checker (ChenSTeam/Some_tools — versions.json)
// 基于 GitHub 静态 versions.json 的静默自动查更新模块（并行镜像竞速、离线零报错、区分 404 与离线）

const AutoUpdater = (() => {
  const TOOL_ID = 'GelTool';
  const REPO_URL = 'https://github.com/ChenSTeam/Some_tools';
  const SKIP_KEY = 'geltool_skip_update_ver';
  const FETCH_TIMEOUT_MS = 5500;

  // Ordered static manifest endpoints (all CORS-enabled for file:// and https://)
  const MANIFEST_URLS = [
    'https://raw.githubusercontent.com/ChenSTeam/Some_tools/main/versions.json',
    'https://cdn.jsdelivr.net/gh/ChenSTeam/Some_tools@main/versions.json',
    'https://fastly.jsdelivr.net/gh/ChenSTeam/Some_tools@main/versions.json',
    'https://chensteam.github.io/Some_tools/versions.json'
  ];

  let lastResult = null;
  let checking = false;

  function parseSemver(verStr) {
    const clean = String(verStr || '0.0.0').trim().replace(/^v/i, '').split('-')[0];
    const parts = clean.split('.').map(n => parseInt(n, 10) || 0);
    return [parts[0] || 0, parts[1] || 0, parts[2] || 0];
  }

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
        signal: ctrl ? ctrl.signal : undefined
      });
      if (!res.ok) {
        const err = new Error('HTTP ' + res.status);
        err.httpStatus = res.status;
        throw err;
      }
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

  // Race all mirrors in parallel — resolves on first valid manifest, otherwise summarizes errors
  function raceMirrors(urls, bust) {
    return new Promise((resolve) => {
      let settled = false;
      let remaining = urls.length;
      const errors = [];

      urls.forEach((base) => {
        fetchJsonWithTimeout(`${base}?t=${bust}`, FETCH_TIMEOUT_MS)
          .then((json) => {
            if (settled) return;
            if (json && json.tools && json.tools[TOOL_ID] && json.tools[TOOL_ID].version) {
              settled = true;
              resolve({ ok: true, data: json.tools[TOOL_ID], sourceUrl: base });
              return;
            }
            errors.push({ url: base, httpStatus: 200, message: 'Invalid manifest schema' });
            remaining--;
            if (remaining === 0 && !settled) resolve({ ok: false, errors });
          })
          .catch((err) => {
            if (settled) return;
            errors.push({ url: base, httpStatus: err && err.httpStatus ? err.httpStatus : 0, message: err ? err.message : 'Network error' });
            remaining--;
            if (remaining === 0 && !settled) resolve({ ok: false, errors });
          });
      });
    });
  }

  async function check(opts = {}) {
    const silent = !!opts.silent;
    const localVer = formatVer(typeof GELTOOL_VERSION !== 'undefined' ? GELTOOL_VERSION : 'v1.0.0');

    if (silent && typeof navigator !== 'undefined' && navigator.onLine === false) {
      return { status: 'offline', localVer, repoUrl: REPO_URL };
    }
    if (checking && lastResult) return lastResult;
    checking = true;

    const bust = opts.force ? Date.now() : Math.floor(Date.now() / 60000);
    const outcome = await raceMirrors(MANIFEST_URLS, bust);
    checking = false;

    if (!outcome.ok) {
      const any404 = (outcome.errors || []).some(e => e.httpStatus === 404);
      lastResult = {
        status: any404 ? 'not_found' : 'offline',
        localVer,
        repoUrl: REPO_URL,
        errors: outcome.errors || []
      };
      return lastResult;
    }

    const data = outcome.data;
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
      sourceUrl: outcome.sourceUrl
    };
    return lastResult;
  }

  async function downloadLatest(info) {
    const urls = [
      info?.downloadUrl,
      info?.cdnDownloadUrl,
      `https://fastly.jsdelivr.net/gh/ChenSTeam/Some_tools@main/${TOOL_ID}/${TOOL_ID}.html`
    ].filter(Boolean);
    for (const url of urls) {
      try {
        const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
        const timer = ctrl ? setTimeout(() => ctrl.abort(), 12000) : null;
        let res;
        try {
          res = await fetch(`${url}?t=${Date.now()}`, { signal: ctrl ? ctrl.signal : undefined });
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
      } catch {}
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
