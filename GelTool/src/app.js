// GelTool Main Interactive Application Controller (UI Events, Canvas Interaction, Matrix Editor & Shortcuts)
// GelTool 主交互控制器（界面绑定、画布交互、处理矩阵编辑器与快捷键管理）

(() => {
  const $ = (id) => document.getElementById(id);
  const mainCanvas = $('mainCanvas');
  const mainCtx = mainCanvas.getContext('2d');
  const histCanvas = $('histCanvas');
  const histCtx = histCanvas.getContext('2d');

  let currentLayout = null;
  let lastGelOrigin = null;
  let initialLoadedState = null;
  let pendingConfirmAction = null;
  let scrollState = { minPanX: 0, maxPanX: 0, minPanY: 0, maxPanY: 0, usableW: 1, usableH: 1 };
  let drag = null;
  let spaceDown = false;
  let pendingReplaceChannelId = null;
  let pendingReplaceWbPanelId = null;
  let pendingMarkerRefKey = null;

  function updateDocActionButtons() {
    const hasSrc = !!ImagePipeline.getSource();
    const isCollage = !!(appState.wbStack?.enabled || appState.multichannel?.enabled);
    const hb = $('btnBackHome'), rb = $('btnResetAll'), cb = $('btnCompare');
    if (hb) hb.disabled = !hasSrc;
    if (rb) rb.disabled = !hasSrc;
    if (cb) {
      cb.disabled = !hasSrc || isCollage;
      if (isCollage && uiState.compareRaw) {
        uiState.compareRaw = false;
        cb.classList.remove('active');
      }
    }
  }

  function showConfirmModal({ title, message, confirmText, danger = false, onConfirm }) {
    $('confirmModalTitle').textContent = title || '';
    $('confirmModalMsg').textContent = message || '';
    const okBtn = $('btnConfirmOk');
    okBtn.textContent = confirmText || t('confirmOk');
    okBtn.classList.toggle('btn-danger', !!danger);
    okBtn.classList.toggle('btn-primary', !danger);
    pendingConfirmAction = onConfirm || null;
    $('confirmModal').classList.add('open');
  }

  function closeConfirmModal() {
    $('confirmModal').classList.remove('open');
    pendingConfirmAction = null;
  }

  async function copyTextSafe(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    }
  }

  function toast(msg, ms = 2600) {
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = msg;
    $('toastContainer').appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transition = 'opacity 0.25s';
      setTimeout(() => el.remove(), 260);
    }, ms);
  }

  function escapeAttr(s) {
    return String(s ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  }

  // --- Viewport & Coordinates ---
  function resizeViewportCanvas() {
    const stage = $('canvasStage');
    const dpr = window.devicePixelRatio || 1;
    const w = Math.max(1, stage.clientWidth);
    const h = Math.max(1, stage.clientHeight);
    if (mainCanvas.width !== Math.round(w * dpr) || mainCanvas.height !== Math.round(h * dpr)) {
      mainCanvas.width = Math.round(w * dpr);
      mainCanvas.height = Math.round(h * dpr);
    }
  }

  function screenToFigure(clientX, clientY) {
    const rect = mainCanvas.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    return { x: (sx - uiState.panX) / uiState.zoom, y: (sy - uiState.panY) / uiState.zoom, sx, sy };
  }

  function getActiveGelCanvas() {
    const { rotatedCanvas, croppedCanvas } = ImagePipeline.getCanvases();
    return uiState.tool === 'crop' ? rotatedCanvas : croppedCanvas;
  }

  function fitView() {
    if (!ImagePipeline.getSource()) return;
    const stage = $('canvasStage');
    const vw = stage.clientWidth, vh = stage.clientHeight;
    const gelCvs = getActiveGelCanvas();
    const isCropMode = uiState.tool === 'crop';
    const layout = GelRenderer.computeLayout(gelCvs, appState, isCropMode);
    const pad = 34;
    const scale = Math.min((vw - pad * 2) / layout.totalW, (vh - pad * 2) / layout.totalH, 3);
    uiState.zoom = Math.max(0.08, scale);
    uiState.panX = (vw - layout.totalW * uiState.zoom) / 2;
    uiState.panY = (vh - layout.totalH * uiState.zoom) / 2;
    lastGelOrigin = { gelX: layout.gelX, gelY: layout.gelY, isCrop: isCropMode };
    updateZoomDisplay();
    requestDraw();
  }

  function updateScrollbars(layout, vw, vh) {
    const trackX = $('scrollTrackX'), thumbX = $('scrollThumbX');
    const trackY = $('scrollTrackY'), thumbY = $('scrollThumbY');
    if (!trackX || !thumbX || !trackY || !thumbY) return;
    if (!layout || !ImagePipeline.getSource()) {
      trackX.classList.remove('visible');
      trackY.classList.remove('visible');
      return;
    }

    const pad = 48;
    const contentW = layout.totalW * uiState.zoom;
    const contentH = layout.totalH * uiState.zoom;

    const needX = contentW > vw - 28 || uiState.panX < 4 || (uiState.panX + contentW) > (vw - 4);
    const needY = contentH > vh - 28 || uiState.panY < 4 || (uiState.panY + contentH) > (vh - 4);

    if (needX) {
      const maxPanX = Math.max(pad, uiState.panX);
      const minPanX = Math.min(vw - contentW - pad, uiState.panX);
      const spanX = Math.max(1, maxPanX - minPanX);
      const trackW = Math.max(40, trackX.clientWidth || (vw - 24));
      const ratioX = Math.max(0.12, Math.min(0.88, vw / (contentW + pad * 2)));
      const thumbW = Math.max(30, Math.round(trackW * ratioX));
      const usableW = Math.max(1, trackW - thumbW);
      const fracX = Math.max(0, Math.min(1, (maxPanX - uiState.panX) / spanX));
      thumbX.style.width = thumbW + 'px';
      thumbX.style.transform = `translateX(${Math.round(fracX * usableW)}px)`;
      trackX.classList.add('visible');
      scrollState.minPanX = minPanX; scrollState.maxPanX = maxPanX; scrollState.usableW = usableW;
    } else {
      trackX.classList.remove('visible');
    }

    if (needY) {
      const maxPanY = Math.max(pad, uiState.panY);
      const minPanY = Math.min(vh - contentH - pad, uiState.panY);
      const spanY = Math.max(1, maxPanY - minPanY);
      const trackH = Math.max(40, trackY.clientHeight || (vh - 24));
      const ratioY = Math.max(0.12, Math.min(0.88, vh / (contentH + pad * 2)));
      const thumbH = Math.max(30, Math.round(trackH * ratioY));
      const usableH = Math.max(1, trackH - thumbH);
      const fracY = Math.max(0, Math.min(1, (maxPanY - uiState.panY) / spanY));
      thumbY.style.height = thumbH + 'px';
      thumbY.style.transform = `translateY(${Math.round(fracY * usableH)}px)`;
      trackY.classList.add('visible');
      scrollState.minPanY = minPanY; scrollState.maxPanY = maxPanY; scrollState.usableH = usableH;
    } else {
      trackY.classList.remove('visible');
    }
  }

  function updateZoomDisplay() {
    const pct = Math.round(uiState.zoom * 100) + '%';
    $('btnZoomFit').textContent = pct;
    $('stZoom').textContent = pct;
  }

  // --- Render Loop ---
  let drawQueued = false;
  function requestDraw() {
    if (drawQueued) return;
    drawQueued = true;
    requestAnimationFrame(() => {
      drawQueued = false;
      drawMain();
    });
  }

  function reprocessAndDraw(recomputeAnalysis = true) {
    if (!ImagePipeline.getSource()) return;
    ImagePipeline.process(appState.adjust, appState.multichannel, appState.wbStack);
    drawHistogram();
    if (recomputeAnalysis) {
      GelAnalysis.recomputeAllRois(appState.analysis);
      renderAnalysisPanels();
    }
    updateIntegrityBadge();
    requestDraw();
  }

  function drawMain() {
    resizeViewportCanvas();
    const dpr = window.devicePixelRatio || 1;
    const stage = $('canvasStage');
    const vw = stage.clientWidth, vh = stage.clientHeight;

    mainCtx.save();
    mainCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    mainCtx.clearRect(0, 0, vw, vh);

    if (!ImagePipeline.getSource()) {
      mainCtx.restore();
      updateScrollbars(null, vw, vh);
      return;
    }

    const gelCvs = getActiveGelCanvas();
    const { rawCroppedCanvas } = ImagePipeline.getCanvases();
    const isCropMode = uiState.tool === 'crop';

    // Gel-Anchored Pan Stabilization: keep the gel image pinned on screen when auto-margins expand!
    const layout = GelRenderer.computeLayout(gelCvs, appState, isCropMode);
    if (lastGelOrigin && lastGelOrigin.isCrop === isCropMode) {
      const dGelX = layout.gelX - lastGelOrigin.gelX;
      const dGelY = layout.gelY - lastGelOrigin.gelY;
      if (dGelX !== 0) uiState.panX -= dGelX * uiState.zoom;
      if (dGelY !== 0) uiState.panY -= dGelY * uiState.zoom;
    }
    lastGelOrigin = { gelX: layout.gelX, gelY: layout.gelY, isCrop: isCropMode };

    mainCtx.translate(uiState.panX, uiState.panY);
    mainCtx.scale(uiState.zoom, uiState.zoom);

    currentLayout = layout;

    // Live Canvas Dimension Readouts
    const dimStr = `${layout.totalW} × ${layout.totalH} px`;
    $('lblCanvasDim').textContent = dimStr;
    $('stCanvasDim').textContent = `${t('canvasLabel')}: ${dimStr}`;

    // Figure drop shadow
    mainCtx.save();
    mainCtx.shadowColor = 'rgba(0,0,0,0.45)';
    mainCtx.shadowBlur = 22 / uiState.zoom;
    mainCtx.shadowOffsetY = 6 / uiState.zoom;
    mainCtx.fillStyle = appState.layout.bgColor === 'transparent' ? '#ffffff' : appState.layout.bgColor;
    mainCtx.fillRect(0, 0, layout.totalW, layout.totalH);
    mainCtx.restore();

    currentLayout = GelRenderer.renderFigure(mainCtx, gelCvs, rawCroppedCanvas, appState, {
      isExport: false,
      tool: uiState.tool,
      showGrid: uiState.showGrid,
      compareRaw: uiState.compareRaw,
      compareSplit: uiState.compareSplit,
      selectedAnnoId: uiState.selectedAnnoId,
      selectedRoiId: uiState.selectedRoiId,
      selectedBandId: uiState.selectedBandId,
      activeDragGuideY: uiState.activeDragGuideY,
      activeDragLaneIdx: uiState.activeDragLaneIdx,
      hoverHit: drag ? null : uiState.hoverHit,
      tempCrop: uiState.tempCrop
    });

    mainCtx.restore();
    updateScrollbars(currentLayout, vw, vh);
  }

  // --- Histogram ---
  function drawHistogram() {
    const hist = ImagePipeline.getHistogram();
    const w = histCanvas.width, h = histCanvas.height;
    histCtx.clearRect(0, 0, w, h);
    histCtx.fillStyle = uiState.theme === 'light' ? '#f1f5f9' : '#0b0f16';
    histCtx.fillRect(0, 0, w, h);

    let maxLog = 1;
    for (let i = 0; i < 256; i++) {
      const lv = Math.log1p(hist[i]);
      if (lv > maxLog) maxLog = lv;
    }
    histCtx.fillStyle = uiState.theme === 'light' ? '#64748b' : '#475569';
    for (let i = 0; i < 256; i++) {
      const barH = (Math.log1p(hist[i]) / maxLog) * (h - 8);
      histCtx.fillRect((i / 256) * w, h - barH, Math.ceil(w / 256) + 0.5, barH);
    }

    const adj = getActiveEditTarget(appState).adjust;
    const bx = (adj.black / 100) * w;
    const wx = (adj.white / 100) * w;
    histCtx.fillStyle = 'rgba(0, 0, 0, 0.35)';
    histCtx.fillRect(0, 0, bx, h);
    histCtx.fillRect(wx, 0, w - wx, h);

    histCtx.strokeStyle = '#3b82f6';
    histCtx.lineWidth = 1.6;
    histCtx.beginPath();
    const invGamma = 1 / Math.max(0.15, adj.gamma);
    for (let px = 0; px <= w; px += 2) {
      const norm = px / w;
      const b0 = adj.black / 100;
      const w0 = Math.max(b0 + 0.005, adj.white / 100);
      let v = Math.max(0, Math.min(1, (norm - b0) / (w0 - b0)));
      v = Math.pow(v, invGamma);
      if (adj.invert) v = 1 - v;
      const py = h - 3 - v * (h - 6);
      if (px === 0) histCtx.moveTo(px, py); else histCtx.lineTo(px, py);
    }
    histCtx.stroke();

    histCtx.strokeStyle = '#14b8a6';
    histCtx.lineWidth = 2;
    histCtx.beginPath();
    histCtx.moveTo(bx, 0); histCtx.lineTo(bx, h);
    histCtx.moveTo(wx, 0); histCtx.lineTo(wx, h);
    histCtx.stroke();

    $('histMinLbl').textContent = `Min: ${adj.black.toFixed(1)}%`;
    $('histGammaLbl').textContent = `γ: ${adj.gamma.toFixed(2)}`;
    $('histMaxLbl').textContent = `Max: ${adj.white.toFixed(1)}%`;
  }

  let histDrag = null;
  histCanvas.addEventListener('pointerdown', (e) => {
    if (!ImagePipeline.getSource()) return;
    const adj = getActiveEditTarget(appState).adjust;
    const rect = histCanvas.getBoundingClientRect();
    const pct = Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100));
    histDrag = Math.abs(pct - adj.black) <= Math.abs(pct - adj.white) ? 'black' : 'white';
    histCanvas.setPointerCapture(e.pointerId);
    updateHistDrag(pct);
  });
  histCanvas.addEventListener('pointermove', (e) => {
    if (!histDrag) return;
    const rect = histCanvas.getBoundingClientRect();
    updateHistDrag(Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100)));
  });
  histCanvas.addEventListener('pointerup', () => {
    if (histDrag) { histDrag = null; HistoryManager.push(appState, t('histLevels')); }
  });
  function updateHistDrag(pct) {
    const adj = getActiveEditTarget(appState).adjust;
    if (histDrag === 'black') adj.black = Math.min(adj.white - 1, +pct.toFixed(1));
    else adj.white = Math.max(adj.black + 1, +pct.toFixed(1));
    syncAdjustUI();
    reprocessAndDraw(false);
  }

  // --- File Decoding & Loading ---
  function loadHtmlImage(url) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Invalid image'));
      img.src = url;
    });
  }

  function htmlImageToFloatSource(img, fileName) {
    const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    ctx.drawImage(img, 0, 0);
    const d = ctx.getImageData(0, 0, w, h).data;
    const n = w * h;
    const r = new Float32Array(n), g = new Float32Array(n), b = new Float32Array(n);
    let gray = true;
    for (let i = 0; i < n; i++) {
      const rv = d[i * 4], gv = d[i * 4 + 1], bv = d[i * 4 + 2];
      r[i] = rv / 255; g[i] = gv / 255; b[i] = bv / 255;
      if (gray && (Math.abs(rv - gv) > 2 || Math.abs(gv - bv) > 2)) gray = false;
    }
    return { width: w, height: h, r, g, b, bitDepth: 8, rawMax: 255, isGrayscale: gray, fileName };
  }

  async function decodeImageFile(file) {
    const name = file.name || 'image.png';
    if (/\.tiff?$/i.test(name) || file.type === 'image/tiff') {
      const buf = await file.arrayBuffer();
      const decoded = await TiffDecoder.decode(buf);
      decoded.fileName = name;
      return { imgObj: decoded, isTiff: true };
    }
    const url = URL.createObjectURL(file);
    try {
      const img = await loadHtmlImage(url);
      return { imgObj: htmlImageToFloatSource(img, name), isTiff: false };
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  async function loadFile(file) {
    if (!file) return;
    const name = file.name || 'image';
    if (name.toLowerCase().endsWith('.json')) {
      try {
        await loadProjectJson(JSON.parse(await file.text()));
        toast(t('loadedImgToast') + ': ' + name);
      } catch (err) {
        toast('Project load error: ' + err.message, 3500);
      }
      return;
    }
    try {
      const { imgObj, isTiff } = await decodeImageFile(file);
      onSourceLoaded(imgObj, isTiff);
    } catch (err) {
      toast(t('tiffError') + ': ' + err.message, 4000);
    }
  }

  async function addChannelFiles(fileList) {
    const files = Array.from(fileList || []);
    if (!files.length) return;

    for (const file of files) {
      try {
        const { imgObj } = await decodeImageFile(file);
        if (!ImagePipeline.getSource()) {
          ImagePipeline.setSource(imgObj);
          $('emptyState').classList.add('hidden');
          $('stImageInfo').textContent = `${imgObj.fileName} (${imgObj.width}×${imgObj.height}, ${imgObj.bitDepth}-bit)`;
        }

        if (pendingReplaceChannelId) {
          const ch = appState.multichannel.channels.find(c => c.id === pendingReplaceChannelId);
          if (ch) {
            ImagePipeline.setChannelSource(ch.id, imgObj);
            ch.name = file.name.replace(/\.[^.]+$/, '');
          }
          pendingReplaceChannelId = null;
        } else {
          const idx = appState.multichannel.channels.length;
          const id = uid('ch');
          ImagePipeline.setChannelSource(id, imgObj);
          appState.multichannel.channels.push({
            id,
            name: file.name.replace(/\.[^.]+$/, '') || `Ch ${idx + 1}`,
            color: CHANNEL_COLORS[idx % CHANNEL_COLORS.length],
            visible: true,
            black: 2,
            white: 95,
            gain: 1.0,
            invert: false,
            offsetX: 0,
            offsetY: 0
          });
        }
      } catch (err) {
        toast('Channel load failed: ' + err.message, 3500);
      }
    }

    appState.multichannel.enabled = true;
    appState.wbStack.enabled = false;
    // Switch to dark background by default for fluorescence if newly enabled
    if (appState.multichannel.channels.length >= 2 && appState.layout.bgColor === '#ffffff') {
      applyBgColor('#000000', false);
    }
    syncAllUI();
    reprocessAndDraw(true);
    HistoryManager.push(appState);
    fitView();
  }

  function seedWbPanelFromCurrentGel() {
    const src = ImagePipeline.getSource();
    if (!src || appState.wbStack.panels.length > 0) return;
    const id = uid('wb');
    ImagePipeline.setWbSource(id, src);
    const mainRefSrc = ImagePipeline.getMarkerRefSource('main');
    if (mainRefSrc) ImagePipeline.setMarkerRefSource(id, mainRefSrc);
    appState.wbStack.panels.push({
      id,
      title: src.fileName.replace(/\.[^.]+$/, '') || 'Blot 1',
      visible: true,
      adjust: JSON.parse(JSON.stringify(appState.adjust)),
      markers: JSON.parse(JSON.stringify(appState.markers || [])),
      markerRef: JSON.parse(JSON.stringify(appState.markerRef || createDefaultMarkerRef()))
    });
    appState.wbStack.activePanelId = id;
  }

  async function addWbPanelFiles(fileList) {
    const files = Array.from(fileList || []);
    if (!files.length) return;

    // If user already had a single blot open and adds more strips, keep the existing blot as Panel 1!
    if (!pendingReplaceWbPanelId && ImagePipeline.getSource() && !appState.wbStack.panels.length) {
      seedWbPanelFromCurrentGel();
    }

    for (const file of files) {
      try {
        const { imgObj } = await decodeImageFile(file);
        if (!ImagePipeline.getSource()) {
          ImagePipeline.setSource(imgObj);
          $('emptyState').classList.add('hidden');
          $('stImageInfo').textContent = `${imgObj.fileName} (${imgObj.width}×${imgObj.height}, ${imgObj.bitDepth}-bit)`;
          updateDocActionButtons();
        }
        const cleanTitle = file.name.replace(/\.[^.]+$/, '') || `Blot ${appState.wbStack.panels.length + 1}`;
        if (pendingReplaceWbPanelId) {
          const p = appState.wbStack.panels.find(x => x.id === pendingReplaceWbPanelId);
          if (p) {
            ImagePipeline.setWbSource(p.id, imgObj);
            if (!p.title || /^Blot \d+$/i.test(p.title)) p.title = cleanTitle;
          }
          pendingReplaceWbPanelId = null;
        } else {
          const id = uid('wb');
          ImagePipeline.setWbSource(id, imgObj);
          const adj = createDefaultAdjust();
          adj.channel = imgObj.isGrayscale ? 'lum' : 'orig';
          appState.wbStack.panels.push({
            id,
            title: cleanTitle,
            visible: true,
            adjust: adj,
            markers: [],
            markerRef: createDefaultMarkerRef()
          });
          appState.wbStack.activePanelId = id;
        }
      } catch (err) {
        toast('WB panel load failed: ' + err.message, 3500);
      }
    }

    appState.wbStack.enabled = true;
    appState.multichannel.enabled = false;
    syncAllUI();
    reprocessAndDraw(true);
    HistoryManager.push(appState, t('histWbAdd'));
    fitView();
  }

  async function loadMarkerRefFile(file) {
    if (!file) return;
    try {
      const { imgObj } = await decodeImageFile(file);
      const tgt = getActiveEditTarget(appState);
      const key = pendingMarkerRefKey || tgt.markerRefKey;
      pendingMarkerRefKey = null;

      let mref = tgt.markerRef;
      if (key !== 'main' && appState.wbStack.enabled) {
        const p = appState.wbStack.panels.find(x => x.id === key);
        if (p) {
          appState.wbStack.activePanelId = p.id;
          if (!p.markerRef) p.markerRef = createDefaultMarkerRef();
          mref = p.markerRef;
        }
      }
      ImagePipeline.setMarkerRefSource(key, imgObj);
      mref.enabled = true;
      mref.fileName = imgObj.fileName;
      syncAllUI();
      reprocessAndDraw(false);
      HistoryManager.push(appState, t('histMarkerRef'));
      toast(`${t('mkRefLoadedToast')}: ${imgObj.fileName}`);
    } catch (err) {
      toast('Marker photo load failed: ' + err.message, 3500);
    }
  }

  function onSourceLoaded(imgObj, isTiff, customSetup = null, channelsData = null, wbStackData = null) {
    ImagePipeline.clearChannelSources();
    ImagePipeline.clearWbSources();
    ImagePipeline.clearMarkerRefSources();
    ImagePipeline.setSource(imgObj);
    appState = createDefaultState();

    if (channelsData && channelsData.length) {
      appState.multichannel.channels = channelsData.map(cd => {
        ImagePipeline.setChannelSource(cd.id, cd.img);
        return {
          id: cd.id, name: cd.name, color: cd.color, visible: cd.visible,
          black: cd.black, white: cd.white, gain: cd.gain, invert: cd.invert,
          offsetX: cd.offsetX || 0, offsetY: cd.offsetY || 0
        };
      });
    }

    const wbList = Array.isArray(wbStackData) ? wbStackData : (wbStackData && wbStackData.panels);
    if (wbList && wbList.length) {
      appState.wbStack.panels = wbList.map(pd => {
        ImagePipeline.setWbSource(pd.id, pd.img);
        if (pd.markerRefImg) ImagePipeline.setMarkerRefSource(pd.id, pd.markerRefImg);
        return {
          id: pd.id,
          title: pd.title,
          visible: pd.visible !== false,
          adjust: Object.assign(createDefaultAdjust(), pd.adjust || {}),
          markers: pd.markers || [],
          markerRef: Object.assign(createDefaultMarkerRef(), pd.markerRef || {})
        };
      });
      appState.wbStack.enabled = true;
      appState.wbStack.activePanelId = appState.wbStack.panels[0].id;
    }

    if (customSetup) {
      if (customSetup.preset) applyPresetToState(customSetup.preset, false);
      if (customSetup.multichannel) Object.assign(appState.multichannel, customSetup.multichannel);
      if (customSetup.wbStack) Object.assign(appState.wbStack, customSetup.wbStack);
      if (customSetup.layout) Object.assign(appState.layout, customSetup.layout);
      if (customSetup.lanes) Object.assign(appState.lanes, customSetup.lanes);
      if (customSetup.matrix) Object.assign(appState.matrix, customSetup.matrix);
      if (customSetup.brackets) appState.brackets = customSetup.brackets;
      if (customSetup.markers) appState.markers = customSetup.markers;
      if (customSetup.annotations) appState.annotations = customSetup.annotations;
      const activeMks = getActiveEditTarget(appState).markers;
      if (activeMks.length) uiState.activeMarkerId = activeMks[0].id;
    } else {
      ImagePipeline.process(appState.adjust, appState.multichannel, appState.wbStack);
      if (isTiff && imgObj.bitDepth >= 16 && imgObj.maxVal < 0.75) {
        const auto = ImagePipeline.computeAutoLevels();
        appState.adjust.black = auto.black;
        appState.adjust.white = auto.white;
      }
      appState.adjust.channel = imgObj.isGrayscale ? 'lum' : 'orig';
    }

    $('emptyState').classList.add('hidden');
    $('stImageInfo').textContent = `${imgObj.fileName} (${imgObj.width}×${imgObj.height}, ${imgObj.bitDepth}-bit)`;
    uiState.selectedAnnoId = null;
    uiState.selectedRoiId = null;
    uiState.selectedBandId = null;
    uiState.compareRaw = false;
    $('btnCompare').classList.remove('active');
    setTool('select');

    initialLoadedState = JSON.parse(JSON.stringify(appState));
    HistoryManager.clear();
    syncAllUI();
    reprocessAndDraw(true);
    HistoryManager.push(appState, `${t('histOpen')}: ${imgObj.fileName}`);
    updateDocActionButtons();
    fitView();
    if (wbStackData) switchTab('wbstack');
    else if (channelsData) switchTab('channels');
    toast(`${t('loadedImgToast')}: ${imgObj.fileName}`);
  }

  async function loadProjectJson(proj) {
    if (!proj || !proj.sourceDataUrl || !proj.state) throw new Error('Invalid project file');
    ImagePipeline.clearChannelSources();
    ImagePipeline.clearWbSources();
    ImagePipeline.clearMarkerRefSources();
    const img = await loadHtmlImage(proj.sourceDataUrl);
    const src = htmlImageToFloatSource(img, proj.sourceMeta?.fileName || 'project.png');
    if (proj.sourceMeta?.bitDepth) src.bitDepth = proj.sourceMeta.bitDepth;
    ImagePipeline.setSource(src);

    // Restore multi-channel source images if present
    if (proj.channelSources) {
      for (const [chId, cInfo] of Object.entries(proj.channelSources)) {
        const cImg = await loadHtmlImage(cInfo.dataUrl);
        const cSrc = htmlImageToFloatSource(cImg, cInfo.fileName || chId);
        if (cInfo.bitDepth) cSrc.bitDepth = cInfo.bitDepth;
        ImagePipeline.setChannelSource(chId, cSrc);
      }
    }

    // Restore WB Stack panel images if present
    if (proj.wbSources) {
      for (const [pId, pInfo] of Object.entries(proj.wbSources)) {
        const pImg = await loadHtmlImage(pInfo.dataUrl);
        const pSrc = htmlImageToFloatSource(pImg, pInfo.fileName || pId);
        if (pInfo.bitDepth) pSrc.bitDepth = pInfo.bitDepth;
        ImagePipeline.setWbSource(pId, pSrc);
      }
    }

    // Restore Marker Reference photos if present
    if (proj.markerRefSources) {
      for (const [mKey, mInfo] of Object.entries(proj.markerRefSources)) {
        const mImg = await loadHtmlImage(mInfo.dataUrl);
        const mSrc = htmlImageToFloatSource(mImg, mInfo.fileName || mKey);
        if (mInfo.bitDepth) mSrc.bitDepth = mInfo.bitDepth;
        ImagePipeline.setMarkerRefSource(mKey, mSrc);
      }
    }

    const def = createDefaultState();
    appState = Object.assign(def, proj.state);
    appState.markerRef = Object.assign(createDefaultMarkerRef(), appState.markerRef || {});
    appState.wbStack = Object.assign(def.wbStack, appState.wbStack || {});
    uiState.activeMarkerId = getActiveEditTarget(appState).markers[0]?.id || null;
    uiState.selectedAnnoId = null;
    uiState.selectedRoiId = null;
    uiState.selectedBandId = null;
    $('emptyState').classList.add('hidden');
    $('stImageInfo').textContent = `${src.fileName} (${src.width}×${src.height}, ${src.bitDepth}-bit)`;
    initialLoadedState = JSON.parse(JSON.stringify(appState));
    HistoryManager.clear();
    syncAllUI();
    reprocessAndDraw(true);
    HistoryManager.push(appState, `${t('histOpenProj')}: ${src.fileName}`);
    updateDocActionButtons();
    fitView();
  }

  function loadDemo(type) {
    if (type === 'dna') {
      const d = DemoGels.generateDNA(); onSourceLoaded(d.image, false, d.setup);
    } else if (type === 'protein') {
      const d = DemoGels.generateProtein(); onSourceLoaded(d.image, false, d.setup);
    } else if (type === 'wb') {
      const d = DemoGels.generateWesternBlot(); onSourceLoaded(d.image, false, d.setup);
    } else if (type === 'multichannel') {
      const d = DemoGels.generateMultiChannel(); onSourceLoaded(d.image, false, d.setup, d.channelsData);
    } else if (type === 'wbstack') {
      const d = DemoGels.generateWbStack(); onSourceLoaded(d.image, false, d.setup, null, d.wbStackData);
    }
  }

  function getWbPanelCropAspect(panel) {
    if (!panel) return null;
    const dims = ImagePipeline.getWbRotatedDims(panel.id, panel.adjust);
    if (!dims || !dims.width || !dims.height) return null;
    const c = panel.adjust?.crop || { x: 0, y: 0, w: 1, h: 1 };
    const pw = Math.max(1, c.w * dims.width);
    const ph = Math.max(1, c.h * dims.height);
    return pw / ph;
  }

  function getWbPanelRenderedSize(panel) {
    const uW = appState.wbStack.targetWidth || 440;
    const ratio = getWbPanelCropAspect(panel);
    if (!ratio) return { w: uW, h: 120 };
    return { w: uW, h: Math.max(24, Math.round(uW / ratio)) };
  }

  function computeUniformCropForPanel(panel, targetRatio) {
    const dims = ImagePipeline.getWbRotatedDims(panel.id, panel.adjust);
    if (!dims || !dims.width || !dims.height || !targetRatio) return null;
    const oldCrop = panel.adjust?.crop || { x: 0, y: 0, w: 1, h: 1 };
    const cx = oldCrop.x + oldCrop.w / 2;
    const cy = oldCrop.y + oldCrop.h / 2;
    let wNew = Math.max(0.05, Math.min(1, oldCrop.w));
    let hNew = (wNew * dims.width) / (targetRatio * dims.height);
    if (hNew > 1) {
      hNew = 1;
      wNew = Math.max(0.05, Math.min(1, (hNew * targetRatio * dims.height) / dims.width));
    }
    const xNew = Math.max(0, Math.min(1 - wNew, cx - wNew / 2));
    const yNew = Math.max(0, Math.min(1 - hNew, cy - hNew / 2));
    return { x: +xNew.toFixed(5), y: +yNew.toFixed(5), w: +wNew.toFixed(5), h: +hNew.toFixed(5) };
  }

  function matchAllWbStripHeights() {
    const wb = appState.wbStack;
    if (!wb.enabled || wb.panels.length < 2) return;
    const active = wb.panels.find(p => p.id === wb.activePanelId) || wb.panels[0];
    const targetRatio = getWbPanelCropAspect(active);
    if (!targetRatio) return;

    for (const p of wb.panels) {
      if (p.id === active.id) continue;
      const oldCrop = { ...(p.adjust?.crop || { x: 0, y: 0, w: 1, h: 1 }) };
      const newCrop = computeUniformCropForPanel(p, targetRatio);
      if (!newCrop) continue;
      remapCoordinatesForCrop(appState, oldCrop, newCrop, p);
      p.adjust.crop = newCrop;
    }
    syncAllUI();
    reprocessAndDraw(true);
    HistoryManager.push(appState, t('histWbUniformCrop'));
    fitView();
    const sz = getWbPanelRenderedSize(active);
    toast(t('wbMatchHeightToast').replace('{w}', String(sz.w)).replace('{h}', String(sz.h)));
  }

  function copyCropToAllWbStrips() {
    const wb = appState.wbStack;
    if (!wb.enabled || wb.panels.length < 2) return;
    const active = wb.panels.find(p => p.id === wb.activePanelId) || wb.panels[0];
    const srcCrop = { ...(active.adjust?.crop || { x: 0, y: 0, w: 1, h: 1 }) };
    for (const p of wb.panels) {
      if (p.id === active.id) continue;
      const oldCrop = { ...(p.adjust?.crop || { x: 0, y: 0, w: 1, h: 1 }) };
      const newCrop = { ...srcCrop };
      remapCoordinatesForCrop(appState, oldCrop, newCrop, p);
      p.adjust.crop = newCrop;
    }
    syncAllUI();
    reprocessAndDraw(true);
    HistoryManager.push(appState, t('histWbCopyCrop'));
    fitView();
    toast(t('wbCopyCropToast'));
  }

  // --- Tool & Tab Switching ---
  function setTool(tool) {
    if (uiState.tool === 'crop' && tool !== 'crop') {
      uiState.tempCrop = null;
      uiState.lockedCropRatio = null;
    }
    uiState.tool = tool;
    document.querySelectorAll('#toolRail .tool-btn').forEach(b => b.classList.toggle('active', b.dataset.tool === tool));

    const banner = $('modeBanner'), applyBtn = $('btnBannerApply');
    if (tool === 'crop') {
      const tgt = getActiveEditTarget(appState);
      uiState.tempCrop = { ...tgt.adjust.crop };
      uiState.lockedCropRatio = null;
      let lockSuffix = '';
      if (tgt.isWbPanel && appState.wbStack.lockCropAspect) {
        const refPanel = appState.wbStack.panels.find(p => p.id !== tgt.panel.id && p.visible !== false) || tgt.panel;
        const refRatio = getWbPanelCropAspect(refPanel);
        if (refRatio) {
          uiState.lockedCropRatio = refRatio;
          const snapped = computeUniformCropForPanel(tgt.panel, refRatio);
          if (snapped) uiState.tempCrop = snapped;
          lockSuffix = ` (${t('wbCropLockedTag')})`;
        }
      }
      $('modeBannerText').textContent = tgt.isWbPanel ? `[${tgt.label}] ${t('cropBanner')}${lockSuffix}` : t('cropBanner');
      applyBtn.style.display = 'inline-flex';
      banner.classList.add('visible');
      fitView();
    } else if (tool === 'measureBand') {
      $('modeBannerText').textContent = t('measureBanner');
      applyBtn.style.display = 'none';
      banner.classList.add('visible');
    } else {
      banner.classList.remove('visible');
    }

    const mbBtn = $('btnToggleMeasureBand');
    if (mbBtn) mbBtn.textContent = tool === 'measureBand' ? t('stopMeasureBand') : t('startMeasureBand');
    if (tool === 'marker' || tool === 'lane') switchTab('annotate');
    else if (tool === 'dens') switchTab('analyze');

    const stage = $('canvasStage');
    if (tool === 'pan') stage.style.cursor = 'grab';
    else if (['arrow', 'triangle', 'pointer', 'rect', 'text', 'dens', 'measureBand'].includes(tool)) stage.style.cursor = 'crosshair';
    else stage.style.cursor = 'default';
    requestDraw();
  }

  function switchTab(tabName) {
    document.querySelectorAll('.inspector-tabs .tab-btn').forEach(b => b.classList.toggle('active', b.dataset.tab === tabName));
    document.querySelectorAll('.tab-pane').forEach(p => p.classList.toggle('active', p.id === 'pane-' + tabName));
  }

  function applyBgColor(bg, pushHistory = true) {
    appState.layout.bgColor = bg;
    const autoTxt = bg === '#000000' ? '#ffffff' : '#111111';
    appState.layout.textColor = autoTxt;
    appState.layout.borderColor = bg === '#000000' ? '#444444' : '#111111';
    for (const mk of appState.markers) {
      if (['#ffffff', '#111111', '#000000'].includes(mk.color)) mk.color = autoTxt;
    }
    for (const p of (appState.wbStack?.panels || [])) {
      for (const mk of (p.markers || [])) {
        if (['#ffffff', '#111111', '#000000'].includes(mk.color)) mk.color = autoTxt;
      }
    }
    for (const br of appState.brackets) {
      if (['#ffffff', '#111111', '#000000'].includes(br.color)) br.color = autoTxt;
    }
    for (const an of appState.annotations) {
      if ((an.type === 'text' || an.type === 'pointer') && ['#ffffff', '#111111', '#000000'].includes(an.color)) {
        an.color = autoTxt;
      }
    }
    if (pushHistory) HistoryManager.push(appState, t('bgColor'));
  }

  function applyPresetToState(presetKey, pushHistory = true) {
    const p = GEL_PRESETS[presetKey];
    if (!p) return;
    const adj = getActiveEditTarget(appState).adjust;
    adj.preset = presetKey;
    adj.channel = p.channel;
    adj.lut = p.lut;
    adj.invert = p.invert;
    appState.layout.borderWidth = p.borderWidth;
    applyBgColor(p.bgColor, false);
    appState.layout.borderColor = p.borderColor;
    syncAllUI();
    reprocessAndDraw(true);
    if (pushHistory) HistoryManager.push(appState, `${t('presets')}: ${presetKey}`);
  }

  function updateIntegrityBadge() {
    const a = getActiveEditTarget(appState).adjust;
    const nonlin = Math.abs(a.gamma - 1.0) > 0.005 || a.bgFlatten;
    const badge = $('stIntegrity');
    badge.className = 'status-badge ' + (nonlin ? 'warn' : 'ok');
    badge.textContent = nonlin ? t('nonlinearWarn') : t('linearOk');
    $('gammaWarnBox').classList.toggle('visible', Math.abs(a.gamma - 1.0) > 0.005);
  }

  // --- UI Sync ---
  function syncAdjustUI() {
    const tgt = getActiveEditTarget(appState);
    const a = tgt.adjust;
    const wbBanner = $('wbActiveHintAdjust');
    if (wbBanner) {
      wbBanner.style.display = tgt.isWbPanel ? 'flex' : 'none';
      if (tgt.isWbPanel) wbBanner.textContent = `${t('wbEditingTarget')}: ${tgt.label}`;
    }
    $('slBlack').value = a.black; $('valBlack').textContent = a.black.toFixed(1) + '%';
    $('slWhite').value = a.white; $('valWhite').textContent = a.white.toFixed(1) + '%';
    $('slGamma').value = a.gamma; $('valGamma').textContent = a.gamma.toFixed(2);
    $('slBrightness').value = a.brightness; $('valBrightness').textContent = a.brightness;
    $('slContrast').value = a.contrast; $('valContrast').textContent = a.contrast;
    $('chkInvert').checked = a.invert;
    $('selChannel').value = a.channel;
    $('selLut').value = a.lut;
    $('chkBgFlatten').checked = a.bgFlatten;
    $('slBgStrength').value = a.bgStrength; $('valBgStrength').textContent = a.bgStrength + '%';
    $('slBgRadius').value = a.bgRadius; $('valBgRadius').textContent = a.bgRadius + 'px';
    $('slRotate').value = a.rotateDeg; $('valRotate').textContent = a.rotateDeg.toFixed(1) + '°';
    $('chkGrid').checked = uiState.showGrid;
    document.querySelectorAll('#presetGrid .preset-chip').forEach(b => b.classList.toggle('active', b.dataset.preset === a.preset));

    const lay = appState.layout;
    document.querySelectorAll('#canvasModeSeg .seg-btn').forEach(b => {
      b.classList.toggle('active', (b.dataset.cmode === 'auto') === !!lay.autoMargin);
    });
    $('autoPaddingRow').style.display = lay.autoMargin ? 'block' : 'none';
    $('manualMarginsRow').style.display = lay.autoMargin ? 'none' : 'block';
    $('slExtraPad').value = lay.extraPadding ?? 16;
    $('valExtraPad').textContent = (lay.extraPadding ?? 16) + 'px';
    $('numMarginT').value = lay.marginTop;
    $('numMarginB').value = lay.marginBottom;
    $('numMarginL').value = lay.marginLeft;
    $('numMarginR').value = lay.marginRight;
    $('slBorderWidth').value = lay.borderWidth;
    $('valBorderWidth').textContent = lay.borderWidth + 'px';
    $('clrBorder').value = lay.borderColor;
    $('selFont').value = lay.fontFamily;
    document.querySelectorAll('#bgModeSeg .seg-btn').forEach(b => b.classList.toggle('active', b.dataset.bg === lay.bgColor));
  }

  function syncChannelsUI() {
    const mc = appState.multichannel;
    $('chkMcEnabled').checked = !!mc.enabled;
    $('selMcLayout').value = mc.layout || 'horizontal';
    $('selMcBlend').value = mc.blend || 'screen';
    $('slMcGap').value = mc.gap ?? 18;
    $('valMcGap').textContent = (mc.gap ?? 18) + 'px';
    $('chkMcShowMerge').checked = !!mc.showMerge;
    $('chkMcShowTitles').checked = !!mc.showTitles;

    const wrap = $('channelListWrap');
    wrap.innerHTML = '';
    if (!mc.channels.length) {
      wrap.innerHTML = `<div class="section"><div class="section-note" style="margin:0">${t('mcEmptyTip')}</div></div>`;
      return;
    }

    mc.channels.forEach((ch, idx) => {
      const card = document.createElement('div');
      card.className = 'channel-card' + (ch.visible ? '' : ' disabled');
      card.style.borderLeftColor = ch.color;

      const swatchHtml = CHANNEL_COLORS.map(c =>
        `<button class="mini-swatch ${ch.color.toLowerCase() === c.toLowerCase() ? 'active' : ''}" style="background:${c}" data-sw="${c}" title="${c}"></button>`
      ).join('');

      card.innerHTML = `
        <div class="channel-head">
          <input type="checkbox" ${ch.visible ? 'checked' : ''} data-r="vis">
          <input type="text" value="${escapeAttr(ch.name)}" data-r="name">
          <button class="btn btn-sm" data-r="rep">${t('mcReplace')}</button>
          <button class="btn btn-sm btn-danger" style="padding:0 5px" data-r="del">✕</button>
        </div>
        <div class="ctrl-row" style="margin-bottom:5px">
          <div class="color-swatches">${swatchHtml}</div>
          <input type="color" value="${ch.color}" data-r="col">
          <label style="display:flex;align-items:center;gap:3px;font-size:11px;cursor:pointer">
            <input type="checkbox" ${ch.invert ? 'checked' : ''} data-r="inv"> ${t('invert')}
          </label>
        </div>
        <div class="ctrl-row" style="margin-bottom:4px">
          <span class="ctrl-label">Min</span>
          <input type="range" min="0" max="95" step="0.5" value="${ch.black}" data-r="black">
          <span class="ctrl-val" style="min-width:34px" data-v="black">${ch.black}%</span>
        </div>
        <div class="ctrl-row" style="margin-bottom:4px">
          <span class="ctrl-label">Max</span>
          <input type="range" min="5" max="100" step="0.5" value="${ch.white}" data-r="white">
          <span class="ctrl-val" style="min-width:34px" data-v="white">${ch.white}%</span>
        </div>
        <div class="ctrl-row" style="margin-bottom:4px">
          <span class="ctrl-label">${t('mcGain')}</span>
          <input type="range" min="0.2" max="2.5" step="0.05" value="${ch.gain}" data-r="gain">
          <span class="ctrl-val" style="min-width:34px" data-v="gain">${Number(ch.gain).toFixed(2)}</span>
        </div>
        <div class="ctrl-row" style="margin-bottom:0">
          <span class="ctrl-label">${t('mcShift')}</span>
          <div style="display:flex;gap:4px">
            <input type="number" min="-40" max="40" value="${ch.offsetX || 0}" style="width:52px" data-r="ox">
            <input type="number" min="-40" max="40" value="${ch.offsetY || 0}" style="width:52px" data-r="oy">
          </div>
        </div>
      `;

      card.querySelector('[data-r="vis"]').addEventListener('change', (e) => {
        ch.visible = e.target.checked;
        syncChannelsUI(); reprocessAndDraw(true); HistoryManager.push(appState);
      });
      card.querySelector('[data-r="name"]').addEventListener('input', (e) => {
        ch.name = e.target.value;
        reprocessAndDraw(false);
      });
      card.querySelector('[data-r="rep"]').addEventListener('click', () => {
        pendingReplaceChannelId = ch.id;
        $('channelFileInput').click();
      });
      card.querySelector('[data-r="del"]').addEventListener('click', () => {
        mc.channels.splice(idx, 1);
        ImagePipeline.removeChannelSource(ch.id);
        if (!mc.channels.length) mc.enabled = false;
        syncChannelsUI(); reprocessAndDraw(true); HistoryManager.push(appState); fitView();
      });
      card.querySelectorAll('[data-sw]').forEach(sw => {
        sw.addEventListener('click', () => {
          ch.color = sw.dataset.sw;
          syncChannelsUI(); reprocessAndDraw(false); HistoryManager.push(appState);
        });
      });
      card.querySelector('[data-r="col"]').addEventListener('input', (e) => {
        ch.color = e.target.value; card.style.borderLeftColor = ch.color; reprocessAndDraw(false);
      });
      card.querySelector('[data-r="inv"]').addEventListener('change', (e) => {
        ch.invert = e.target.checked; reprocessAndDraw(false); HistoryManager.push(appState);
      });

      const bindChRange = (role, prop, suffix = '') => {
        const sl = card.querySelector(`[data-r="${role}"]`);
        const vl = card.querySelector(`[data-v="${role}"]`);
        sl.addEventListener('input', () => {
          ch[prop] = parseFloat(sl.value);
          if (prop === 'black' && ch.black >= ch.white) ch.white = Math.min(100, ch.black + 1);
          if (prop === 'white' && ch.white <= ch.black) ch.black = Math.max(0, ch.white - 1);
          vl.textContent = (prop === 'gain' ? ch[prop].toFixed(2) : ch[prop]) + suffix;
          reprocessAndDraw(false);
        });
        sl.addEventListener('change', () => HistoryManager.push(appState));
      };
      bindChRange('black', 'black', '%');
      bindChRange('white', 'white', '%');
      bindChRange('gain', 'gain', '');

      card.querySelector('[data-r="ox"]').addEventListener('input', (e) => {
        ch.offsetX = parseInt(e.target.value) || 0; reprocessAndDraw(false);
      });
      card.querySelector('[data-r="oy"]').addEventListener('input', (e) => {
        ch.offsetY = parseInt(e.target.value) || 0; reprocessAndDraw(false);
      });

      wrap.appendChild(card);
    });
  }

  function syncWbStackUI() {
    const wb = appState.wbStack;
    if (!wb || !$('chkWbEnabled')) return;
    $('chkWbEnabled').checked = !!wb.enabled;
    $('slWbWidth').value = wb.targetWidth || 440;
    $('valWbWidth').textContent = (wb.targetWidth || 440) + 'px';
    $('slWbGap').value = wb.gap ?? 28;
    $('valWbGap').textContent = (wb.gap ?? 28) + 'px';
    $('selWbTitlePos').value = wb.titlePos || 'bottom';
    $('slWbTitleFs').value = wb.titleFontSize || 16;
    $('valWbTitleFs').textContent = (wb.titleFontSize || 16) + 'px';
    $('chkWbTitleBold').checked = !!wb.titleBold;
    $('slWbTitleOx').value = wb.titleOffsetX || 0;
    $('valWbTitleOx').textContent = Math.round(wb.titleOffsetX || 0) + 'px';
    $('slWbTitleOy').value = wb.titleOffsetY || 0;
    $('valWbTitleOy').textContent = Math.round(wb.titleOffsetY || 0) + 'px';
    $('chkWbUnitTopOnly').checked = wb.unitTopOnly !== false;
    $('chkWbLockAspect').checked = !!wb.lockCropAspect;

    const wrap = $('wbPanelListWrap');
    wrap.innerHTML = '';
    if (!wb.panels.length) {
      wrap.innerHTML = `<div class="section"><div class="section-note" style="margin:0">${t('wbEmptyTip')}</div></div>`;
      return;
    }

    if (!wb.panels.some(p => p.id === wb.activePanelId)) {
      wb.activePanelId = wb.panels[0].id;
    }

    // Check if all visible panels have matching rendered heights (within 2px tolerance)
    const visSizes = wb.panels.filter(p => p.visible !== false).map(p => getWbPanelRenderedSize(p));
    const refH = visSizes.length ? visSizes[0].h : 0;
    const allSameH = visSizes.length <= 1 || visSizes.every(s => Math.abs(s.h - refH) <= 2);

    wb.panels.forEach((p, idx) => {
      const isActive = p.id === wb.activePanelId;
      const hasRef = !!ImagePipeline.getMarkerRefSource(p.id);
      const refOn = hasRef && p.markerRef && p.markerRef.enabled;
      const sz = getWbPanelRenderedSize(p);

      const card = document.createElement('div');
      card.className = 'wb-panel-card' + (isActive ? ' active' : '') + (p.visible === false ? ' disabled' : '');
      card.innerHTML = `
        <div class="wb-card-head">
          <input type="checkbox" ${p.visible !== false ? 'checked' : ''} data-r="vis" title="${t('wbVisibleTip')}">
          <span class="wb-card-idx">#${idx + 1}</span>
          <input type="text" value="${escapeAttr(p.title || '')}" placeholder="${escapeAttr(t('wbTitlePh'))}" data-r="title">
          <button class="mx-mini-btn" data-r="up" ${idx === 0 ? 'disabled' : ''}>↑</button>
          <button class="mx-mini-btn" data-r="dn" ${idx === wb.panels.length - 1 ? 'disabled' : ''}>↓</button>
          <button class="mx-mini-btn danger" data-r="del">✕</button>
        </div>
        <div class="wb-card-actions">
          <button class="btn btn-sm" data-r="adj">${t('wbActAdjust')}</button>
          <button class="btn btn-sm" data-r="crop">${t('wbActCrop')}</button>
          <button class="btn btn-sm ${refOn ? 'active' : ''}" data-r="mkref" title="${t('mkRefBtnTip')}">${hasRef ? t('wbActMkRefOn') : t('wbActMkRef')}</button>
          <button class="btn btn-sm" data-r="rep">${t('mcReplace')}</button>
        </div>
        <div class="wb-card-meta">
          <span class="wb-dim-badge ${allSameH ? 'matched' : 'mismatch'}" title="${allSameH ? t('wbDimMatchTip') : t('wbDimMismatchTip')}">${sz.w} × ${sz.h} px</span>
          ${hasRef ? `<label style="display:flex;align-items:center;gap:3px;font-size:10.5px;cursor:pointer;color:var(--teal)" title="${t('mkRefToggleTip')}"><input type="checkbox" ${refOn ? 'checked' : ''} data-r="refvis">${t('mkRefEnable')}</label>` : ''}
        </div>
      `;

      const selectThisPanel = () => {
        if (wb.activePanelId !== p.id) {
          wb.activePanelId = p.id;
          uiState.activeMarkerId = (p.markers && p.markers[0]?.id) || null;
          syncAdjustUI();
          syncWbStackUI();
          renderMarkerEditor();
          reprocessAndDraw(false);
        }
      };

      card.addEventListener('click', (e) => {
        if (['INPUT', 'BUTTON', 'LABEL'].includes(e.target.tagName)) return;
        selectThisPanel();
      });
      card.querySelector('[data-r="vis"]').addEventListener('change', (e) => {
        p.visible = e.target.checked;
        syncWbStackUI(); reprocessAndDraw(false); HistoryManager.push(appState, t('wbStackTab'));
      });
      const titleInp = card.querySelector('[data-r="title"]');
      const syncTitle = () => { p.title = titleInp.value; requestDraw(); };
      titleInp.addEventListener('focus', selectThisPanel);
      titleInp.addEventListener('input', (e) => { if (!e.isComposing) syncTitle(); });
      titleInp.addEventListener('compositionend', syncTitle);
      titleInp.addEventListener('change', () => HistoryManager.push(appState, t('wbStackTab')));

      card.querySelector('[data-r="up"]').addEventListener('click', () => {
        if (idx > 0) { [wb.panels[idx - 1], wb.panels[idx]] = [wb.panels[idx], wb.panels[idx - 1]]; syncWbStackUI(); reprocessAndDraw(false); HistoryManager.push(appState, t('wbStackTab')); }
      });
      card.querySelector('[data-r="dn"]').addEventListener('click', () => {
        if (idx < wb.panels.length - 1) { [wb.panels[idx + 1], wb.panels[idx]] = [wb.panels[idx], wb.panels[idx + 1]]; syncWbStackUI(); reprocessAndDraw(false); HistoryManager.push(appState, t('wbStackTab')); }
      });
      card.querySelector('[data-r="del"]').addEventListener('click', () => {
        wb.panels.splice(idx, 1);
        ImagePipeline.removeWbSource(p.id);
        ImagePipeline.removeMarkerRefSource(p.id);
        if (!wb.panels.length) wb.enabled = false;
        else if (wb.activePanelId === p.id) wb.activePanelId = wb.panels[0].id;
        syncAllUI(); reprocessAndDraw(true); HistoryManager.push(appState, t('wbStackTab')); fitView();
      });
      card.querySelector('[data-r="adj"]').addEventListener('click', () => {
        selectThisPanel(); switchTab('adjust');
      });
      card.querySelector('[data-r="crop"]').addEventListener('click', () => {
        wb.activePanelId = p.id;
        syncAdjustUI(); syncWbStackUI();
        ImagePipeline.process(appState.adjust, appState.multichannel, appState.wbStack);
        setTool('crop');
      });
      card.querySelector('[data-r="mkref"]').addEventListener('click', () => {
        wb.activePanelId = p.id;
        if (hasRef) {
          syncAllUI(); switchTab('annotate');
        } else {
          pendingMarkerRefKey = p.id;
          $('markerRefFileInput').click();
        }
      });
      card.querySelector('[data-r="rep"]').addEventListener('click', () => {
        pendingReplaceWbPanelId = p.id;
        $('wbPanelFileInput').click();
      });

      const refVis = card.querySelector('[data-r="refvis"]');
      if (refVis) {
        refVis.addEventListener('change', (e) => {
          if (!p.markerRef) p.markerRef = createDefaultMarkerRef();
          p.markerRef.enabled = e.target.checked;
          syncWbStackUI(); renderMarkerEditor(); requestDraw();
          HistoryManager.push(appState, t('histMarkerRef'));
        });
      }

      wrap.appendChild(card);
    });
  }

  function syncAnnotateUI() {
    const l = appState.lanes;
    $('chkLanesEnabled').checked = l.enabled;
    $('lanesControls').style.display = l.enabled ? 'block' : 'none';
    $('numLaneCount').value = l.count;
    $('selLanePos').value = l.position || 'belowMatrix';
    if (document.activeElement !== $('txtLaneNames')) {
      $('txtLaneNames').value = l.labels.slice(0, l.count).join(', ');
    }
    $('slLaneFont').value = l.fontSize;
    $('valLaneFont').textContent = l.fontSize + 'px';
    $('chkLaneBold').checked = l.bold;
    $('slLaneOffsetY').value = l.offsetY || 0;
    $('valLaneOffsetY').textContent = Math.round(l.offsetY || 0) + 'px';
    $('chkLaneGuides').checked = !!l.showGuides;
    document.querySelectorAll('#laneAlignModeSeg .seg-btn').forEach(b => b.classList.toggle('active', b.dataset.amode === (l.alignMode || 'single')));
    document.querySelectorAll('#laneAngleSeg .seg-btn').forEach(b => b.classList.toggle('active', Number(b.dataset.angle) === l.angle));

    const mx = appState.matrix;
    $('chkMatrixEnabled').checked = !!mx.enabled;
    $('slMxFont').value = mx.fontSize || 13;
    $('valMxFont').textContent = (mx.fontSize || 13) + 'px';
    $('slMxRowH').value = mx.rowHeight || 22;
    $('valMxRowH').textContent = (mx.rowHeight || 22) + 'px';
    $('slMxOffsetY').value = mx.offsetY || 0;
    $('valMxOffsetY').textContent = Math.round(mx.offsetY || 0) + 'px';
    $('slMxTitleX').value = mx.titleOffsetX || 0;
    $('valMxTitleX').textContent = Math.round(mx.titleOffsetX || 0) + 'px';
    $('chkMxDivider').checked = mx.showDivider !== false;
    $('chkMxRowLines').checked = !!mx.showRowLines;
    $('selMxAlign').value = mx.titleAlign || 'right';

    renderMatrixList();
    renderBracketList();
    renderMarkerEditor();
    renderAnnoInspector();
  }

  // Cycle treatment cell: '-' -> '+' -> '' (blank) -> '-'
  // 循环切换处理格子：− → + → 空 → −
  function cycleMatrixCell(cur) {
    const s = String(cur ?? '').trim();
    if (s === '-') return '+';
    if (s === '+') return '';
    return '-';
  }

  function isFirstLaneMarker() {
    const firstLbl = (appState.lanes.labels[0] || '').trim().toLowerCase();
    return firstLbl === 'm' || firstLbl === 'marker' || firstLbl === 'ladder';
  }

  let activeInlineEditor = null;

  function closeCanvasInlineEditor(commit = false) {
    const inp = $('canvasInlineEditor');
    if (!inp || !activeInlineEditor) return;
    const ctx = activeInlineEditor;
    activeInlineEditor = null;
    const val = inp.value;
    inp.style.display = 'none';
    if (commit && typeof ctx.onCommit === 'function') ctx.onCommit(val);
  }

  // Floating in-place canvas text editor with full Chinese IME support & Tab navigation!
  function openCanvasInlineEditor({ figX, figY, width = 92, value = '', placeholder = '', onCommit, onTab }) {
    closeCanvasInlineEditor(true);
    const inp = $('canvasInlineEditor');
    if (!inp) return;
    const sx = uiState.panX + figX * uiState.zoom;
    const sy = uiState.panY + figY * uiState.zoom;
    const w = Math.max(66, Math.min(220, Math.round(width * Math.max(0.85, Math.min(1.4, uiState.zoom)))));
    inp.value = String(value ?? '');
    inp.placeholder = placeholder || '';
    inp.style.width = w + 'px';
    inp.style.left = Math.round(sx - w / 2) + 'px';
    inp.style.top = Math.round(sy - 14) + 'px';
    inp.style.display = 'block';
    activeInlineEditor = { onCommit, onTab };
    setTimeout(() => { inp.focus(); inp.select(); }, 0);
  }

  function editMatrixCellOnCanvas(rowIdx, laneIdx) {
    const row = appState.matrix.rows[rowIdx];
    if (!row || row.type === 'wedge' || !currentLayout) return;
    if (!Array.isArray(row.values)) row.values = [];
    const box = (currentLayout.matrixHitBoxes || []).find(b => b.rowIdx === rowIdx && b.laneIdx === laneIdx);
    const fx = box ? (box.cx ?? (box.x + box.w / 2)) : (currentLayout.gelX + getLanePositions(appState.lanes)[laneIdx] * currentLayout.gelW);
    const fy = box ? (box.cy ?? (box.y + box.h / 2)) : (currentLayout.gelY - 24);
    openCanvasInlineEditor({
      figX: fx, figY: fy, width: Math.max(70, box ? box.w + 14 : 76),
      value: row.values[laneIdx] ?? '',
      placeholder: t('mxInlinePh'),
      onCommit: (val) => {
        row.values[laneIdx] = val.trim();
        appState.matrix.enabled = true;
        HistoryManager.push(appState, t('matrixSection'));
        renderMatrixList();
        requestDraw();
      },
      onTab: (dir) => {
        const nextLane = laneIdx + dir;
        if (nextLane >= 0 && nextLane < appState.lanes.count) {
          setTimeout(() => editMatrixCellOnCanvas(rowIdx, nextLane), 15);
        }
      }
    });
  }

  function editLaneLabelOnCanvas(laneIdx) {
    if (!currentLayout) return;
    const box = (currentLayout.laneHitBoxes || []).find(b => b.laneIdx === laneIdx);
    const fx = box ? (box.x + box.w / 2) : (currentLayout.gelX + getLanePositions(appState.lanes)[laneIdx] * currentLayout.gelW);
    const fy = box ? (box.y + box.h / 2) : (currentLayout.gelY - 18);
    openCanvasInlineEditor({
      figX: fx, figY: fy, width: Math.max(76, box ? box.w + 18 : 80),
      value: appState.lanes.labels[laneIdx] || '',
      placeholder: t('editLanePrompt'),
      onCommit: (val) => {
        appState.lanes.labels[laneIdx] = val.trim();
        HistoryManager.push(appState, t('lanesSection'));
        syncAnnotateUI();
        requestDraw();
      },
      onTab: (dir) => {
        const nextLane = laneIdx + dir;
        if (nextLane >= 0 && nextLane < appState.lanes.count) {
          setTimeout(() => editLaneLabelOnCanvas(nextLane), 15);
        }
      }
    });
  }

  function parseMultiTokens(str) {
    return String(str || '').split(/[,，、;；\t\r\n]+/).map(s => s.trim());
  }

  function renderMatrixList() {
    const wrap = $('matrixList');
    wrap.innerHTML = '';
    if (!appState.matrix.rows.length) {
      wrap.innerHTML = `<div class="section-note" style="margin:0">${t('mxEmptyHint')}</div>`;
      return;
    }
    const laneCount = Math.max(1, appState.lanes.count);
    const rows = appState.matrix.rows;

    rows.forEach((row, idx) => {
      const rType = row.type || 'symbol';
      if (!Array.isArray(row.values)) row.values = [];
      while (row.values.length < laneCount) row.values.push(rType === 'text' ? '' : '-');
      if (rType === 'wedge') {
        if (row.wedgeStart === undefined) row.wedgeStart = isFirstLaneMarker() && laneCount > 1 ? 1 : 0;
        if (row.wedgeEnd === undefined) row.wedgeEnd = Math.max(0, laneCount - 1);
      }

      const card = document.createElement('div');
      card.className = `mx-row-card type-${rType}`;

      const top = document.createElement('div');
      top.className = 'mx-row-top';
      top.innerHTML = `
        <div class="mx-type-seg" title="${t('mxRowTypeTip')}">
          <button class="mx-type-btn ${rType === 'symbol' ? 'active' : ''}" data-type="symbol" title="${t('mxModeSymbol')}">±</button>
          <button class="mx-type-btn ${rType === 'text' ? 'active' : ''}" data-type="text" title="${t('mxModeText')}">Aa</button>
          <button class="mx-type-btn ${rType === 'wedge' ? 'active' : ''}" data-type="wedge" title="${t('mxModeWedge')}">◢</button>
        </div>
        <input type="text" value="${escapeAttr(row.title)}" placeholder="${escapeAttr(t('mxRowPlaceholder'))}" data-role="title">
        <button class="mx-mini-btn" data-role="up" ${idx === 0 ? 'disabled' : ''}>↑</button>
        <button class="mx-mini-btn" data-role="dn" ${idx === rows.length - 1 ? 'disabled' : ''}>↓</button>
        <button class="mx-mini-btn danger" data-role="del">✕</button>
      `;

      top.querySelectorAll('.mx-type-btn').forEach(tb => {
        tb.addEventListener('click', () => {
          const nextType = tb.dataset.type;
          if (nextType === rType) return;
          row.type = nextType;
          if (nextType === 'wedge') {
            row.wedgeStart = row.wedgeStart ?? (isFirstLaneMarker() && laneCount > 1 ? 1 : 0);
            row.wedgeEnd = row.wedgeEnd ?? Math.max(0, laneCount - 1);
            row.wedgeDir = row.wedgeDir || 'asc';
            row.wedgeStyle = row.wedgeStyle || 'solid';
          }
          appState.matrix.enabled = true;
          HistoryManager.push(appState, t('matrixSection'));
          syncAnnotateUI(); requestDraw();
        });
      });

      const titleInp = top.querySelector('[data-role="title"]');
      titleInp.addEventListener('input', (e) => {
        if (e.isComposing) return;
        row.title = e.target.value; appState.matrix.enabled = true; $('chkMatrixEnabled').checked = true; requestDraw();
      });
      titleInp.addEventListener('compositionend', (e) => {
        row.title = e.target.value; appState.matrix.enabled = true; $('chkMatrixEnabled').checked = true; requestDraw();
      });
      top.querySelector('[data-role="up"]').addEventListener('click', () => {
        if (idx > 0) { [rows[idx - 1], rows[idx]] = [rows[idx], rows[idx - 1]]; HistoryManager.push(appState, t('matrixSection')); renderMatrixList(); requestDraw(); }
      });
      top.querySelector('[data-role="dn"]').addEventListener('click', () => {
        if (idx < rows.length - 1) { [rows[idx + 1], rows[idx]] = [rows[idx], rows[idx + 1]]; HistoryManager.push(appState, t('matrixSection')); renderMatrixList(); requestDraw(); }
      });
      top.querySelector('[data-role="del"]').addEventListener('click', () => {
        rows.splice(idx, 1);
        if (!rows.length) appState.matrix.enabled = false;
        HistoryManager.push(appState, t('matrixSection')); syncAnnotateUI(); requestDraw();
      });

      card.appendChild(top);

      if (rType === 'wedge') {
        // Concentration / Time Wedge Triangle Row Controls (◢ / ◣)
        const wBody = document.createElement('div');
        wBody.className = 'mx-wedge-bar';
        wBody.innerHTML = `
          <span class="mx-sub-lbl">${t('mxWedgeSpan')}</span>
          <input type="number" min="1" max="${laneCount}" value="${Math.min(laneCount, (row.wedgeStart ?? 0) + 1)}" style="width:42px;height:22px" data-w="s">
          <span>–</span>
          <input type="number" min="1" max="${laneCount}" value="${Math.min(laneCount, (row.wedgeEnd ?? (laneCount - 1)) + 1)}" style="width:42px;height:22px" data-w="e">
          <div class="mx-type-seg" style="margin-left:auto">
            <button class="mx-type-btn ${(row.wedgeDir || 'asc') === 'asc' ? 'active' : ''}" data-wdir="asc" title="${t('mxWedgeAsc')}">◢</button>
            <button class="mx-type-btn ${row.wedgeDir === 'desc' ? 'active' : ''}" data-wdir="desc" title="${t('mxWedgeDesc')}">◣</button>
          </div>
          <div class="mx-type-seg">
            <button class="mx-type-btn ${(row.wedgeStyle || 'solid') === 'solid' ? 'active' : ''}" data-wst="solid" title="${t('mxWedgeSolid')}">▲</button>
            <button class="mx-type-btn ${row.wedgeStyle === 'outline' ? 'active' : ''}" data-wst="outline" title="${t('mxWedgeOutline')}">△</button>
          </div>
        `;
        wBody.querySelector('[data-w="s"]').addEventListener('input', (e) => {
          row.wedgeStart = Math.max(0, Math.min(laneCount - 1, (parseInt(e.target.value, 10) || 1) - 1));
          requestDraw();
        });
        wBody.querySelector('[data-w="e"]').addEventListener('input', (e) => {
          row.wedgeEnd = Math.max(0, Math.min(laneCount - 1, (parseInt(e.target.value, 10) || laneCount) - 1));
          requestDraw();
        });
        wBody.querySelectorAll('[data-wdir]').forEach(b => b.addEventListener('click', () => {
          row.wedgeDir = b.dataset.wdir; HistoryManager.push(appState, t('matrixSection')); renderMatrixList(); requestDraw();
        }));
        wBody.querySelectorAll('[data-wst]').forEach(b => b.addEventListener('click', () => {
          row.wedgeStyle = b.dataset.wst; HistoryManager.push(appState, t('matrixSection')); renderMatrixList(); requestDraw();
        }));
        card.appendChild(wBody);
      } else if (rType === 'text') {
        // Inline Spreadsheet Row (direct typing, Chinese IME, Tab/Enter nav, Ctrl+V row paste!)
        const subBar = document.createElement('div');
        subBar.className = 'mx-row-subbar';
        subBar.innerHTML = `
          <span class="mx-sub-hint">${t('mxTextPasteHint')}</span>
          <button class="mx-mini-btn" data-role="allc" title="${t('mxAllClear')}">○</button>
        `;
        subBar.querySelector('[data-role="allc"]').addEventListener('click', () => {
          for (let i = 0; i < laneCount; i++) row.values[i] = '';
          HistoryManager.push(appState, t('matrixSection')); renderMatrixList(); requestDraw();
        });
        card.appendChild(subBar);

        const grid = document.createElement('div');
        grid.className = 'mx-text-cells';
        const inputs = [];
        for (let i = 0; i < laneCount; i++) {
          const cellWrap = document.createElement('div');
          cellWrap.className = 'mx-tcell';
          const laneTag = (appState.lanes.labels[i] && appState.lanes.labels[i].length <= 4) ? appState.lanes.labels[i] : String(i + 1);
          cellWrap.innerHTML = `<span class="mx-cell-idx">${escapeAttr(laneTag)}</span><input type="text" class="mx-tcell-inp" value="${escapeAttr(row.values[i] ?? '')}" placeholder="·">`;
          const inp = cellWrap.querySelector('input');
          inputs.push(inp);

          const syncVal = () => {
            row.values[i] = inp.value.trim();
            appState.matrix.enabled = true; $('chkMatrixEnabled').checked = true;
            requestDraw();
          };
          inp.addEventListener('input', (e) => { if (!e.isComposing) syncVal(); });
          inp.addEventListener('compositionend', syncVal);
          inp.addEventListener('change', () => HistoryManager.push(appState, t('matrixSection')));
          inp.addEventListener('keydown', (e) => {
            if (e.isComposing || e.keyCode === 229) return;
            if (e.key === 'Enter' || (e.key === 'ArrowRight' && inp.selectionStart === inp.value.length)) {
              e.preventDefault();
              if (inputs[i + 1]) { inputs[i + 1].focus(); inputs[i + 1].select(); }
            } else if (e.key === 'ArrowLeft' && inp.selectionStart === 0) {
              e.preventDefault();
              if (inputs[i - 1]) { inputs[i - 1].focus(); inputs[i - 1].select(); }
            }
          });
          // Excel / Multi-value Row Paste: paste "0\t1\t5\t10" or "对照，低，中，高" into any cell!
          inp.addEventListener('paste', (e) => {
            const clip = (e.clipboardData || window.clipboardData)?.getData('text') || '';
            const tokens = clip.split(/[\t,，、;；\r\n]+/).map(s => s.trim());
            if (tokens.length > 1) {
              e.preventDefault();
              for (let k = 0; k < tokens.length && (i + k) < laneCount; k++) {
                row.values[i + k] = tokens[k];
                if (inputs[i + k]) inputs[i + k].value = tokens[k];
              }
              appState.matrix.enabled = true; $('chkMatrixEnabled').checked = true;
              HistoryManager.push(appState, t('matrixSection'));
              requestDraw();
              toast(t('mxPastedRowToast').replace('{n}', String(Math.min(tokens.length, laneCount - i))));
            }
          });
          grid.appendChild(cellWrap);
        }
        card.appendChild(grid);
      } else {
        // Classic Binary Symbol Mode (- / + / Blank) with quick row fill bar
        const subBar = document.createElement('div');
        subBar.className = 'mx-row-subbar';
        subBar.innerHTML = `
          <span class="mx-sub-hint">${t('mxSymQuickHint')}</span>
          <div style="display:flex;gap:3px">
            <button class="mx-mini-btn" data-role="allm" title="${t('mxAllMinus')}">−</button>
            <button class="mx-mini-btn" data-role="allp" title="${t('mxAllPlus')}">+</button>
            <button class="mx-mini-btn" data-role="allc" title="${t('mxAllClear')}">○</button>
          </div>
        `;
        subBar.querySelector('[data-role="allm"]').addEventListener('click', () => {
          const skipM = isFirstLaneMarker();
          for (let i = 0; i < laneCount; i++) row.values[i] = (skipM && i === 0) ? '' : '-';
          appState.matrix.enabled = true; HistoryManager.push(appState, t('matrixSection')); syncAnnotateUI(); requestDraw();
        });
        subBar.querySelector('[data-role="allp"]').addEventListener('click', () => {
          const skipM = isFirstLaneMarker();
          for (let i = 0; i < laneCount; i++) row.values[i] = (skipM && i === 0) ? '' : '+';
          appState.matrix.enabled = true; HistoryManager.push(appState, t('matrixSection')); syncAnnotateUI(); requestDraw();
        });
        subBar.querySelector('[data-role="allc"]').addEventListener('click', () => {
          for (let i = 0; i < laneCount; i++) row.values[i] = '';
          HistoryManager.push(appState, t('matrixSection')); renderMatrixList(); requestDraw();
        });
        card.appendChild(subBar);

        const cellsWrap = document.createElement('div');
        cellsWrap.className = 'mx-cells';
        for (let i = 0; i < laneCount; i++) {
          const raw = String(row.values[i] ?? '').trim();
          const btn = document.createElement('button');
          const cls = raw === '+' ? 'val-plus' : (raw === '-' ? 'val-minus' : (raw === '' ? 'val-empty' : 'val-custom'));
          btn.className = 'mx-cell ' + cls;
          const laneTag = (appState.lanes.labels[i] && appState.lanes.labels[i].length <= 4) ? appState.lanes.labels[i] : String(i + 1);
          const disp = raw === '-' ? '−' : (raw === '' ? '·' : raw);
          btn.innerHTML = `<span class="mx-cell-idx">${escapeAttr(laneTag)}</span><span>${escapeAttr(disp)}</span>`;
          btn.title = `#${i + 1} (${laneTag}): ${raw || 'blank'}`;

          btn.addEventListener('click', (e) => {
            if (e.shiftKey) {
              row.type = 'text';
              appState.matrix.enabled = true;
              renderMatrixList();
              const tInps = card.parentElement?.querySelectorAll('.mx-row-card')[idx]?.querySelectorAll('.mx-tcell-inp');
              if (tInps && tInps[i]) { tInps[i].focus(); tInps[i].select(); }
              return;
            }
            row.values[i] = cycleMatrixCell(raw);
            appState.matrix.enabled = true;
            $('chkMatrixEnabled').checked = true;
            HistoryManager.push(appState, t('matrixSection'));
            renderMatrixList();
            requestDraw();
          });
          btn.addEventListener('contextmenu', (e) => {
            e.preventDefault();
            editMatrixCellOnCanvas(idx, i);
          });
          cellsWrap.appendChild(btn);
        }
        card.appendChild(cellsWrap);
      }

      wrap.appendChild(card);
    });
  }

  function syncWbStackUI() {
    const wb = appState.wbStack;
    if (!wb || !$('chkWbEnabled')) return;
    $('chkWbEnabled').checked = !!wb.enabled;
    $('slWbWidth').value = wb.targetWidth || 440;
    $('valWbWidth').textContent = (wb.targetWidth || 440) + 'px';
    $('slWbGap').value = wb.gap ?? 28;
    $('valWbGap').textContent = (wb.gap ?? 28) + 'px';
    $('selWbTitlePos').value = wb.titlePos || 'bottom';
    $('slWbTitleFs').value = wb.titleFontSize || 16;
    $('valWbTitleFs').textContent = (wb.titleFontSize || 16) + 'px';
    $('chkWbTitleBold').checked = !!wb.titleBold;
    $('slWbTitleOx').value = wb.titleOffsetX || 0;
    $('valWbTitleOx').textContent = Math.round(wb.titleOffsetX || 0) + 'px';
    $('slWbTitleOy').value = wb.titleOffsetY || 0;
    $('valWbTitleOy').textContent = Math.round(wb.titleOffsetY || 0) + 'px';
    $('chkWbUnitTopOnly').checked = wb.unitTopOnly !== false;
    $('chkWbLockAspect').checked = !!wb.lockCropAspect;

    const wrap = $('wbPanelListWrap');
    wrap.innerHTML = '';
    if (!wb.panels.length) {
      wrap.innerHTML = `<div class="section"><div class="section-note" style="margin:0">${t('wbEmptyTip')}</div></div>`;
      return;
    }

    if (!wb.panels.some(p => p.id === wb.activePanelId)) {
      wb.activePanelId = wb.panels[0].id;
    }

    // Check if all visible panels have matching rendered heights (within 2px tolerance)
    const visSizes = wb.panels.filter(p => p.visible !== false).map(p => getWbPanelRenderedSize(p));
    const refH = visSizes.length ? visSizes[0].h : 0;
    const allSameH = visSizes.length <= 1 || visSizes.every(s => Math.abs(s.h - refH) <= 2);

    wb.panels.forEach((p, idx) => {
      const isActive = p.id === wb.activePanelId;
      const hasRef = !!ImagePipeline.getMarkerRefSource(p.id);
      const refOn = hasRef && p.markerRef && p.markerRef.enabled;
      const sz = getWbPanelRenderedSize(p);

      const card = document.createElement('div');
      card.className = 'wb-panel-card' + (isActive ? ' active' : '') + (p.visible === false ? ' disabled' : '');
      card.innerHTML = `
        <div class="wb-card-head">
          <input type="checkbox" ${p.visible !== false ? 'checked' : ''} data-r="vis" title="${t('wbVisibleTip')}">
          <span class="wb-card-idx">#${idx + 1}</span>
          <input type="text" value="${escapeAttr(p.title || '')}" placeholder="${escapeAttr(t('wbTitlePh'))}" data-r="title">
          <button class="mx-mini-btn" data-r="up" ${idx === 0 ? 'disabled' : ''}>↑</button>
          <button class="mx-mini-btn" data-r="dn" ${idx === wb.panels.length - 1 ? 'disabled' : ''}>↓</button>
          <button class="mx-mini-btn danger" data-r="del">✕</button>
        </div>
        <div class="wb-card-actions">
          <button class="btn btn-sm" data-r="adj">${t('wbActAdjust')}</button>
          <button class="btn btn-sm" data-r="crop">${t('wbActCrop')}</button>
          <button class="btn btn-sm ${refOn ? 'active' : ''}" data-r="mkref" title="${t('mkRefBtnTip')}">${hasRef ? t('wbActMkRefOn') : t('wbActMkRef')}</button>
          <button class="btn btn-sm" data-r="rep">${t('mcReplace')}</button>
        </div>
        <div class="wb-card-meta">
          <span class="wb-dim-badge ${allSameH ? 'matched' : 'mismatch'}" title="${allSameH ? t('wbDimMatchTip') : t('wbDimMismatchTip')}">${sz.w} × ${sz.h} px</span>
          ${hasRef ? `<label style="display:flex;align-items:center;gap:3px;font-size:10.5px;cursor:pointer;color:var(--teal)" title="${t('mkRefToggleTip')}"><input type="checkbox" ${refOn ? 'checked' : ''} data-r="refvis">${t('mkRefEnable')}</label>` : ''}
        </div>
      `;

      const selectThisPanel = () => {
        if (wb.activePanelId !== p.id) {
          wb.activePanelId = p.id;
          uiState.activeMarkerId = (p.markers && p.markers[0]?.id) || null;
          syncAdjustUI();
          syncWbStackUI();
          renderMarkerEditor();
          reprocessAndDraw(false);
        }
      };

      card.addEventListener('click', (e) => {
        if (['INPUT', 'BUTTON', 'LABEL'].includes(e.target.tagName)) return;
        selectThisPanel();
      });
      card.querySelector('[data-r="vis"]').addEventListener('change', (e) => {
        p.visible = e.target.checked;
        syncWbStackUI(); reprocessAndDraw(false); HistoryManager.push(appState, t('wbStackTab'));
      });
      const titleInp = card.querySelector('[data-r="title"]');
      const syncTitle = () => { p.title = titleInp.value; requestDraw(); };
      titleInp.addEventListener('focus', selectThisPanel);
      titleInp.addEventListener('input', (e) => { if (!e.isComposing) syncTitle(); });
      titleInp.addEventListener('compositionend', syncTitle);
      titleInp.addEventListener('change', () => HistoryManager.push(appState, t('wbStackTab')));

      card.querySelector('[data-r="up"]').addEventListener('click', () => {
        if (idx > 0) { [wb.panels[idx - 1], wb.panels[idx]] = [wb.panels[idx], wb.panels[idx - 1]]; syncWbStackUI(); reprocessAndDraw(false); HistoryManager.push(appState, t('wbStackTab')); }
      });
      card.querySelector('[data-r="dn"]').addEventListener('click', () => {
        if (idx < wb.panels.length - 1) { [wb.panels[idx + 1], wb.panels[idx]] = [wb.panels[idx], wb.panels[idx + 1]]; syncWbStackUI(); reprocessAndDraw(false); HistoryManager.push(appState, t('wbStackTab')); }
      });
      card.querySelector('[data-r="del"]').addEventListener('click', () => {
        wb.panels.splice(idx, 1);
        ImagePipeline.removeWbSource(p.id);
        ImagePipeline.removeMarkerRefSource(p.id);
        if (!wb.panels.length) wb.enabled = false;
        else if (wb.activePanelId === p.id) wb.activePanelId = wb.panels[0].id;
        syncAllUI(); reprocessAndDraw(true); HistoryManager.push(appState, t('wbStackTab')); fitView();
      });
      card.querySelector('[data-r="adj"]').addEventListener('click', () => {
        selectThisPanel(); switchTab('adjust');
      });
      card.querySelector('[data-r="crop"]').addEventListener('click', () => {
        wb.activePanelId = p.id;
        syncAdjustUI(); syncWbStackUI();
        ImagePipeline.process(appState.adjust, appState.multichannel, appState.wbStack);
        setTool('crop');
      });
      card.querySelector('[data-r="mkref"]').addEventListener('click', () => {
        wb.activePanelId = p.id;
        if (hasRef) {
          syncAllUI(); switchTab('annotate');
        } else {
          pendingMarkerRefKey = p.id;
          $('markerRefFileInput').click();
        }
      });
      card.querySelector('[data-r="rep"]').addEventListener('click', () => {
        pendingReplaceWbPanelId = p.id;
        $('wbPanelFileInput').click();
      });

      const refVis = card.querySelector('[data-r="refvis"]');
      if (refVis) {
        refVis.addEventListener('change', (e) => {
          if (!p.markerRef) p.markerRef = createDefaultMarkerRef();
          p.markerRef.enabled = e.target.checked;
          syncWbStackUI(); renderMarkerEditor(); requestDraw();
          HistoryManager.push(appState, t('histMarkerRef'));
        });
      }

      wrap.appendChild(card);
    });
  }

  function renderBracketList() {
    const wrap = $('bracketList');
    wrap.innerHTML = '';
    if (!appState.brackets.length) {
      wrap.innerHTML = `<div class="section-note" style="margin:0">${t('bracketEmptyHint')}</div>`;
      return;
    }
    appState.brackets.forEach((br, idx) => {
      const isUL = br.style === 'underline';
      const div = document.createElement('div');
      div.className = 'list-row';
      div.innerHTML = `
        <input type="number" min="1" max="${appState.lanes.count}" value="${br.startLane + 1}" style="width:40px" data-role="s">
        <span>–</span>
        <input type="number" min="1" max="${appState.lanes.count}" value="${br.endLane + 1}" style="width:40px" data-role="e">
        <input type="text" value="${escapeAttr(br.label)}" placeholder="Group" style="flex:1" data-role="lbl">
        <button class="btn btn-sm ${isUL ? 'active' : ''}" style="padding:0 5px;min-width:24px" title="${t('bracketStyleTip')}" data-role="style">${isUL ? '—' : '⊓'}</button>
        <button class="btn btn-sm" style="padding:0 5px" title="${t('resetPos')}" data-role="rst">↺</button>
        <button class="btn btn-sm btn-danger" style="padding:0 6px" data-role="del">✕</button>
      `;
      div.querySelector('[data-role="s"]').addEventListener('input', (e) => { br.startLane = Math.max(0, (parseInt(e.target.value) || 1) - 1); requestDraw(); });
      div.querySelector('[data-role="e"]').addEventListener('input', (e) => { br.endLane = Math.max(0, (parseInt(e.target.value) || 1) - 1); requestDraw(); });
      div.querySelector('[data-role="lbl"]').addEventListener('input', (e) => { br.label = e.target.value; requestDraw(); });
      div.querySelector('[data-role="style"]').addEventListener('click', () => {
        br.style = br.style === 'underline' ? 'bracket' : 'underline';
        HistoryManager.push(appState, t('bracketsSection')); renderBracketList(); requestDraw();
      });
      div.querySelector('[data-role="rst"]').addEventListener('click', () => {
        br.offsetX = 0; br.offsetY = 0; HistoryManager.push(appState); requestDraw();
      });
      div.querySelector('[data-role="del"]').addEventListener('click', () => {
        appState.brackets.splice(idx, 1); HistoryManager.push(appState); renderBracketList(); requestDraw();
      });
      wrap.appendChild(div);
    });
  }

  function syncMarkerRefUI(tgt) {
    const box = $('markerRefBox');
    if (!box) return;
    const mref = tgt.markerRef || createDefaultMarkerRef();
    const hasSrc = !!ImagePipeline.getMarkerRefSource(tgt.markerRefKey);
    const badge = $('markerRefFileBadge');
    if (badge) {
      badge.textContent = hasSrc ? (mref.fileName || t('mkRefLoaded')) : t('mkRefNone');
      badge.classList.toggle('loaded', hasSrc);
    }
    const ctrlWrap = $('markerRefControls');
    if (ctrlWrap) ctrlWrap.style.display = hasSrc ? 'block' : 'none';
    const clearBtn = $('btnClearMarkerRef');
    if (clearBtn) clearBtn.style.display = hasSrc ? 'inline-flex' : 'none';
    if (hasSrc) {
      $('chkMarkerRefEnabled').checked = !!mref.enabled;
      const opPct = Math.round((mref.opacity ?? 0.5) * 100);
      $('slMarkerRefOp').value = opPct;
      $('valMarkerRefOp').textContent = opPct + '%';
      $('selMarkerRefBlend').value = mref.blend || 'multiply';
      $('numMarkerRefOx').value = mref.offsetX || 0;
      $('numMarkerRefOy').value = mref.offsetY || 0;
      $('chkMarkerRefHideExp').checked = mref.hideOnExport !== false;
    }
  }

  function renderMarkerEditor() {
    const tgt = getActiveEditTarget(appState);
    const mkList = tgt.markers;
    const wbHint = $('wbActiveHintMarker');
    if (wbHint) {
      wbHint.style.display = tgt.isWbPanel ? 'flex' : 'none';
      if (tgt.isWbPanel) wbHint.textContent = `${t('wbEditingTarget')}: ${tgt.label}`;
    }
    syncMarkerRefUI(tgt);

    const tabsWrap = $('markerTabs'), edWrap = $('markerEditor');
    tabsWrap.innerHTML = ''; edWrap.innerHTML = '';
    if (!mkList.length) {
      edWrap.innerHTML = `<div class="section-note">${t('markerEmptyHint')}</div>`;
      return;
    }
    if (!mkList.some(m => m.id === uiState.activeMarkerId)) uiState.activeMarkerId = mkList[0].id;

    mkList.forEach((mk, idx) => {
      const b = document.createElement('button');
      b.className = 'btn btn-sm' + (mk.id === uiState.activeMarkerId ? ' active' : '');
      b.textContent = `#${idx + 1} ${mk.side === 'right' ? t('sideRight') : t('sideLeft')} (${mk.unit || 'Marker'})`;
      b.addEventListener('click', () => { uiState.activeMarkerId = mk.id; renderMarkerEditor(); });
      tabsWrap.appendChild(b);
    });

    const mk = mkList.find(m => m.id === uiState.activeMarkerId);
    if (!mk) return;
    const presetOpts = Object.keys(LADDER_PRESETS).map(k => `<option value="${escapeAttr(k)}" ${mk.presetName === k ? 'selected' : ''}>${escapeAttr(k)}</option>`).join('');

    edWrap.innerHTML = `
      <div class="ctrl-row">
        <span class="ctrl-label">${t('markerPreset')}</span>
        <select id="mkPresetSel" style="width:146px">${presetOpts}</select>
        <button class="btn btn-sm btn-danger" id="mkDeleteBtn">✕</button>
      </div>
      <div class="ctrl-row">
        <span class="ctrl-label">${t('markerSide')}</span>
        <div class="seg-group" style="width:112px">
          <button class="seg-btn ${mk.side === 'left' ? 'active' : ''}" id="mkSideL">${t('sideLeft')}</button>
          <button class="seg-btn ${mk.side === 'right' ? 'active' : ''}" id="mkSideR">${t('sideRight')}</button>
        </div>
        <input type="text" id="mkUnitInp" value="${escapeAttr(mk.unit)}" placeholder="bp/kDa" style="width:60px">
      </div>
      <div class="ctrl-row">
        <label style="display:flex;align-items:center;gap:4px;font-size:11px;cursor:pointer">
          <input type="checkbox" id="mkShowUnit" ${mk.showUnitHeader ? 'checked' : ''}> ${t('showUnit')}
        </label>
        <div style="display:flex;align-items:center;gap:5px">
          <input type="number" id="mkFontSz" min="8" max="28" value="${mk.fontSize || 13}" style="width:48px">
          <input type="color" id="mkColor" value="${mk.color || '#111111'}">
        </div>
      </div>
      <div class="ctrl-row">
        <span class="ctrl-label">${t('markerOffsetX')}</span>
        <input type="range" id="mkOffsetX" min="-15" max="60" step="1" value="${mk.offsetX || 0}">
        <span class="ctrl-val" id="mkOffsetXVal" style="min-width:34px">${Math.round(mk.offsetX || 0)}px</span>
        <button class="btn btn-sm" id="mkResetPos" title="${t('resetPos')}">↺</button>
      </div>
      <div class="item-list" id="mkBandsList" style="margin-bottom:6px"></div>
      <button class="btn btn-sm" id="mkAddBand" style="width:100%">${t('addBand')}</button>
    `;

    $('mkPresetSel').addEventListener('change', (e) => {
      const p = LADDER_PRESETS[e.target.value];
      if (!p) return;
      mk.presetName = e.target.value; mk.unit = p.unit;
      const logMax = Math.log10(Math.max(...p.bands)), logMin = Math.log10(Math.min(...p.bands));
      const span = Math.max(0.01, logMax - logMin);
      mk.bands = p.bands.map(v => ({
        id: uid('mb'), value: v, label: String(v),
        y: +(0.14 + ((logMax - Math.log10(v)) / span) * 0.72).toFixed(4)
      }));
      HistoryManager.push(appState); renderMarkerEditor(); renderAnalysisPanels(); requestDraw();
    });
    $('mkDeleteBtn').addEventListener('click', () => {
      const tCur = getActiveEditTarget(appState);
      if (tCur.isWbPanel) tCur.panel.markers = tCur.panel.markers.filter(m => m.id !== mk.id);
      else appState.markers = appState.markers.filter(m => m.id !== mk.id);
      uiState.activeMarkerId = getActiveEditTarget(appState).markers[0]?.id || null;
      HistoryManager.push(appState); renderMarkerEditor(); renderAnalysisPanels(); requestDraw();
    });
    $('mkSideL').addEventListener('click', () => { mk.side = 'left'; HistoryManager.push(appState); renderMarkerEditor(); requestDraw(); });
    $('mkSideR').addEventListener('click', () => { mk.side = 'right'; HistoryManager.push(appState); renderMarkerEditor(); requestDraw(); });
    $('mkUnitInp').addEventListener('input', (e) => { mk.unit = e.target.value; renderAnalysisPanels(); requestDraw(); });
    $('mkShowUnit').addEventListener('change', (e) => { mk.showUnitHeader = e.target.checked; requestDraw(); });
    $('mkFontSz').addEventListener('input', (e) => { mk.fontSize = Math.max(8, parseInt(e.target.value) || 13); requestDraw(); });
    $('mkColor').addEventListener('input', (e) => { mk.color = e.target.value; requestDraw(); });
    $('mkOffsetX').addEventListener('input', (e) => {
      mk.offsetX = parseInt(e.target.value) || 0;
      $('mkOffsetXVal').textContent = mk.offsetX + 'px';
      requestDraw();
    });
    $('mkOffsetX').addEventListener('change', () => HistoryManager.push(appState));
    $('mkResetPos').addEventListener('click', () => {
      mk.offsetX = 0; mk.unitOffsetX = 0; mk.unitOffsetY = 0;
      HistoryManager.push(appState); renderMarkerEditor(); requestDraw();
    });

    const bl = $('mkBandsList');
    mk.bands.forEach((b, bi) => {
      const outOfCrop = b.y < -0.005 || b.y > 1.005;
      const clampedVal = Math.max(0.01, Math.min(0.99, b.y));
      const row = document.createElement('div');
      row.className = 'list-row';
      if (outOfCrop) row.style.opacity = '0.68';
      row.innerHTML = `
        <input type="text" value="${escapeAttr(b.label)}" style="width:64px" data-r="lbl">
        <input type="range" min="0.01" max="0.99" step="0.002" value="${clampedVal}" style="flex:1" data-r="y">
        <span style="font-family:var(--font-mono);font-size:10px;min-width:36px;text-align:right;${outOfCrop ? 'color:var(--amber)' : ''}" title="${outOfCrop ? t('outOfCropTip') : ''}">${outOfCrop ? t('outOfCropTag') : Math.round(b.y * 100) + '%'}</span>
        <button class="btn btn-sm btn-danger" style="padding:0 5px" data-r="del">✕</button>
      `;
      row.querySelector('[data-r="lbl"]').addEventListener('input', (e) => {
        b.label = e.target.value;
        const num = parseFloat(e.target.value);
        if (Number.isFinite(num)) b.value = num;
        renderAnalysisPanels(); requestDraw();
      });
      const ySl = row.querySelector('[data-r="y"]');
      ySl.addEventListener('input', (e) => {
        b.y = parseFloat(e.target.value);
        row.style.opacity = '1';
        const sp = row.querySelector('span');
        sp.style.color = '';
        sp.textContent = Math.round(b.y * 100) + '%';
        uiState.activeDragGuideY = b.y;
        renderAnalysisPanels(); requestDraw();
      });
      ySl.addEventListener('change', () => { uiState.activeDragGuideY = null; HistoryManager.push(appState, `${t('histMarker')}: ${b.label}`); requestDraw(); });
      row.querySelector('[data-r="del"]').addEventListener('click', () => {
        mk.bands.splice(bi, 1); HistoryManager.push(appState, t('histMarkerDel')); renderMarkerEditor(); renderAnalysisPanels(); requestDraw();
      });
      bl.appendChild(row);
    });

    $('mkAddBand').addEventListener('click', () => {
      const lastY = mk.bands.length ? Math.min(0.95, mk.bands[mk.bands.length - 1].y + 0.08) : 0.5;
      mk.bands.push({ id: uid('mb'), value: 50, label: '50', y: +lastY.toFixed(3) });
      HistoryManager.push(appState); renderMarkerEditor(); renderAnalysisPanels(); requestDraw();
    });
  }

  function renderAnnoInspector() {
    const wrap = $('annoInspector');
    const an = appState.annotations.find(a => a.id === uiState.selectedAnnoId);
    if (!an) {
      wrap.innerHTML = `<div class="section-note" style="margin:0">${t('noSelection')}</div>`;
      return;
    }
    const hasText = (an.type === 'text' || an.type === 'pointer');
    const hasDir = (an.type === 'triangle');
    const hasStroke = (an.type === 'arrow' || an.type === 'rect' || an.type === 'pointer');

    wrap.innerHTML = `
      <div class="ctrl-row">
        <span class="ctrl-label" style="font-weight:600;color:var(--accent)">${an.type.toUpperCase()}</span>
        <button class="btn btn-sm btn-danger" id="anDelBtn">${t('deleteSelected')}</button>
      </div>
      ${hasText ? `
        <div class="ctrl-row">
          <span class="ctrl-label">${t('textContent')}</span>
          <input type="text" id="anTextInp" value="${escapeAttr(an.text || '')}" style="flex:1">
        </div>
        <div class="ctrl-row">
          <span class="ctrl-label">${t('fontSize')}</span>
          <input type="number" id="anFontInp" min="8" max="42" value="${an.fontSize || 14}" style="width:60px">
          <label style="display:flex;align-items:center;gap:4px;font-size:11px;cursor:pointer">
            <input type="checkbox" id="anBoldChk" ${an.bold ? 'checked' : ''}> ${t('bold')}
          </label>
        </div>` : ''}
      ${hasDir ? `
        <div class="ctrl-row">
          <span class="ctrl-label">${t('dirLabel')}</span>
          <div class="seg-group" id="anTriDir">
            <button class="seg-btn ${an.dir === 'right' || !an.dir ? 'active' : ''}" data-d="right">▶</button>
            <button class="seg-btn ${an.dir === 'left' ? 'active' : ''}" data-d="left">◀</button>
            <button class="seg-btn ${an.dir === 'down' ? 'active' : ''}" data-d="down">▼</button>
            <button class="seg-btn ${an.dir === 'up' ? 'active' : ''}" data-d="up">▲</button>
          </div>
        </div>` : ''}
      <div class="ctrl-row">
        <span class="ctrl-label">${t('color')}</span>
        <input type="color" id="anColorInp" value="${an.color || '#ef4444'}">
        ${hasStroke ? `
          <span class="ctrl-label">${t('strokeWidth')}</span>
          <input type="number" id="anSwInp" min="1" max="8" step="0.5" value="${an.strokeWidth || 2}" style="width:50px">
          <label style="display:flex;align-items:center;gap:3px;font-size:11px;cursor:pointer">
            <input type="checkbox" id="anDashChk" ${an.dashed ? 'checked' : ''}> ${t('dashed')}
          </label>` : ''}
      </div>
    `;

    $('anDelBtn').addEventListener('click', () => {
      appState.annotations = appState.annotations.filter(a => a.id !== an.id);
      uiState.selectedAnnoId = null; HistoryManager.push(appState); renderAnnoInspector(); requestDraw();
    });
    if (hasText) {
      $('anTextInp').addEventListener('input', (e) => { an.text = e.target.value; requestDraw(); });
      $('anFontInp').addEventListener('input', (e) => { an.fontSize = Math.max(8, parseInt(e.target.value) || 14); requestDraw(); });
      $('anBoldChk').addEventListener('change', (e) => { an.bold = e.target.checked; requestDraw(); });
    }
    if (hasDir) {
      document.querySelectorAll('#anTriDir .seg-btn').forEach(b => b.addEventListener('click', () => {
        an.dir = b.dataset.d; renderAnnoInspector(); requestDraw();
      }));
    }
    $('anColorInp').addEventListener('input', (e) => { an.color = e.target.value; requestDraw(); });
    if (hasStroke) {
      $('anSwInp').addEventListener('input', (e) => { an.strokeWidth = Math.max(0.5, parseFloat(e.target.value) || 2); requestDraw(); });
      $('anDashChk').addEventListener('change', (e) => { an.dashed = e.target.checked; requestDraw(); });
    }
  }

  function getAutoBandLabel(groupId, normCenterX) {
    const gRois = (appState.analysis.rois || []).filter(r => !r.isBg && r.groupId === groupId);
    if (appState.lanes.enabled && appState.lanes.count > 0) {
      const xs = getLanePositions(appState.lanes);
      let bestI = 0, bestD = 999;
      for (let i = 0; i < xs.length; i++) {
        const d = Math.abs(xs[i] - normCenterX);
        if (d < bestD) { bestD = d; bestI = i; }
      }
      const laneStep = xs.length > 1 ? Math.abs(xs[1] - xs[0]) : 0.25;
      if (bestD <= laneStep * 0.6) {
        const lbl = (appState.lanes.labels[bestI] || '').trim();
        if (lbl) return lbl;
      }
    }
    return `B${gRois.length + 1}`;
  }

  function renderAnalysisPanels() {
    const activeMarkers = getActiveEditTarget(appState).markers;
    const cal = GelAnalysis.getCalibration(activeMarkers);
    $('mwR2Badge').textContent = cal ? `R² = ${cal.r2.toFixed(4)} (${cal.unit || 'unit'})` : t('uncalibrated');
    for (const m of appState.analysis.measurements) {
      const est = GelAnalysis.estimateSize(m.y, activeMarkers);
      if (est) { m.size = est.size; m.unit = est.unit; }
    }
    const mwWrap = $('mwTableWrap');
    if (!appState.analysis.measurements.length) {
      mwWrap.innerHTML = `<div class="section-note" style="margin:0">${t('noMeasures')}</div>`;
    } else {
      let html = `<table class="data-table"><thead><tr><th>#</th><th>Est. Size</th><th>Y%</th><th></th></tr></thead><tbody>`;
      appState.analysis.measurements.forEach((m, i) => {
        html += `<tr><td>B${i + 1}</td><td style="color:var(--teal);font-weight:700">${GelAnalysis.formatSize(m.size, m.unit)}</td><td>${(m.y * 100).toFixed(1)}%</td><td><button class="btn btn-sm btn-danger" style="height:20px;padding:0 5px" data-mdel="${m.id}">✕</button></td></tr>`;
      });
      mwWrap.innerHTML = html + `</tbody></table>`;
      mwWrap.querySelectorAll('[data-mdel]').forEach(btn => btn.addEventListener('click', () => {
        appState.analysis.measurements = appState.analysis.measurements.filter(m => m.id !== btn.dataset.mdel);
        renderAnalysisPanels(); requestDraw();
      }));
    }

    // --- Multi-Group Densitometry Panel ---
    GelAnalysis.ensureDensState(appState.analysis);
    const cfg = appState.analysis.densConfig;
    const groups = appState.analysis.groups;
    const rois = appState.analysis.rois || [];
    const stats = appState.analysis._groupStats || {};

    $('selDensSource').value = cfg.source || 'raw';
    $('selDensBgMode').value = cfg.bgMode || 'localTB';
    $('slDensBgPad').value = cfg.bgPadPx ?? 4;
    $('valDensBgPad').textContent = (cfg.bgPadPx ?? 4) + 'px';
    $('densBgPadRow').style.display = (cfg.bgMode === 'localTB' || cfg.bgMode === 'localRing') ? 'flex' : 'none';
    $('selDensPolarity').value = cfg.polarity || 'auto';
    $('chkDensSplitBands').checked = cfg.splitBands !== false;
    $('slDensSens').value = cfg.peakSensitivity ?? 45;
    $('valDensSens').textContent = (cfg.peakSensitivity ?? 45) + '%';
    $('densSensRow').style.display = (cfg.splitBands !== false) ? 'flex' : 'none';
    document.querySelectorAll('#densChartSeg .seg-btn').forEach(b => b.classList.toggle('active', b.dataset.cmode === (cfg.chartMode || 'profile')));

    const drawBgBtn = $('btnDrawBgRoi');
    drawBgBtn.classList.toggle('active', !!uiState.densDrawBgMode);

    const hasManualBg = rois.some(r => r.isBg);
    $('densBgWarn').style.display = (cfg.bgMode === 'manualRoi' && !hasManualBg) ? 'block' : 'none';

    // Group selector pills
    const grpBar = $('densGroupBar');
    grpBar.innerHTML = '';
    groups.forEach((g) => {
      const cnt = rois.filter(r => !r.isBg && r.groupId === g.id).length;
      const pill = document.createElement('button');
      pill.className = 'dens-grp-pill' + (g.id === appState.analysis.activeGroupId ? ' active' : '');
      pill.style.setProperty('--grp-col', g.color || '#f59e0b');
      pill.innerHTML = `<span class="dens-grp-dot" style="background:${escapeAttr(g.color || '#f59e0b')}"></span><span>${escapeAttr(g.name)}</span><span class="dens-grp-cnt">${cnt}</span>${g.isControl ? `<span class="dens-ctrl-tag">${t('densCtrlShort')}</span>` : ''}`;
      pill.addEventListener('click', () => {
        appState.analysis.activeGroupId = g.id;
        uiState.densDrawBgMode = false;
        const firstInGrp = rois.find(r => !r.isBg && r.groupId === g.id);
        if (firstInGrp) uiState.selectedRoiId = firstInGrp.id;
        renderAnalysisPanels(); requestDraw();
      });
      grpBar.appendChild(pill);
    });

    GelAnalysis.drawProfileChart($('profileCanvas'), appState.analysis, uiState.selectedRoiId, uiState.selectedBandId);

    const densWrap = $('densTableWrap');
    densWrap.innerHTML = '';
    const hasCtrl = groups.some(g => g.isControl && rois.some(r => !r.isBg && r.groupId === g.id));

    if (!rois.length) {
      densWrap.innerHTML = `<div class="section-note" style="margin:0">${t('noRois')}</div>`;
      if ($('densTableModal').classList.contains('open')) renderDensTableModal();
      return;
    }

    // Render each Band Group separately with independent stats & Bio-Rad sub-band breakdown
    groups.forEach((g) => {
      const gRois = rois.filter(r => !r.isBg && r.groupId === g.id);
      const st = stats[g.id] || { count: 0, totalBands: 0, sum: 0, mean: 0, sd: 0, cvPct: 0 };
      const card = document.createElement('div');
      card.className = 'dens-group-card' + (g.id === appState.analysis.activeGroupId ? ' active' : '');
      card.style.borderLeftColor = g.color || '#f59e0b';

      const head = document.createElement('div');
      head.className = 'dens-group-head';
      head.innerHTML = `
        <input type="text" class="dens-grp-name" value="${escapeAttr(g.name)}" data-grole="name">
        <button class="btn btn-sm ${g.isControl ? 'active' : ''}" style="height:20px;padding:0 5px;font-size:10px" title="${t('densSetCtrlTip')}" data-grole="ctrl">${t('densCtrlShort')}</button>
        ${groups.length > 1 ? `<button class="btn btn-sm btn-danger" style="height:20px;padding:0 5px" data-grole="del">✕</button>` : ''}
      `;
      head.querySelector('[data-grole="name"]').addEventListener('input', (e) => {
        g.name = e.target.value; requestDraw();
      });
      head.querySelector('[data-grole="name"]').addEventListener('change', () => {
        HistoryManager.push(appState, t('histDensEdit')); renderAnalysisPanels();
      });
      head.querySelector('[data-grole="ctrl"]').addEventListener('click', () => {
        const next = !g.isControl;
        for (const og of groups) og.isControl = false;
        g.isControl = next;
        GelAnalysis.recomputeAllRois(appState.analysis);
        HistoryManager.push(appState, t('histDensEdit')); renderAnalysisPanels(); requestDraw();
      });
      const delBtn = head.querySelector('[data-grole="del"]');
      if (delBtn) {
        delBtn.addEventListener('click', () => {
          appState.analysis.rois = appState.analysis.rois.filter(r => r.groupId !== g.id);
          appState.analysis.groups = appState.analysis.groups.filter(og => og.id !== g.id);
          GelAnalysis.recomputeAllRois(appState.analysis);
          HistoryManager.push(appState, t('histDensEdit')); renderAnalysisPanels(); requestDraw();
        });
      }
      card.appendChild(head);

      if (gRois.length) {
        const statBar = document.createElement('div');
        statBar.className = 'dens-stat-bar';
        statBar.textContent = `ROIs=${st.count} (${st.totalBands || st.count} bands) · Σ=${st.sum.toFixed(1)} · Mean=${st.mean.toFixed(1)} ± ${st.sd.toFixed(1)}`;
        card.appendChild(statBar);

        const showCtrlCol = hasCtrl && !g.isControl;
        let tblHtml = `<table class="data-table"><thead><tr><th>${t('densColBand')}</th><th>Adj.Vol</th><th>${showCtrlCol ? 'N/Ctrl' : 'Rel.'}</th><th>%</th><th></th></tr></thead><tbody>`;
        gRois.forEach((r, i) => {
          const isRef = r.id === g.refRoiId;
          const relVal = showCtrlCol && r.ctrlNorm !== null && r.ctrlNorm !== undefined
            ? r.ctrlNorm.toFixed(2)
            : (r.groupRel || 0).toFixed(2);
          const subBands = Array.isArray(r.bands) ? r.bands : [];
          const multiTag = subBands.length >= 2 ? `<span class="dens-multi-tag">${subBands.length}B</span>` : '';
          tblHtml += `<tr style="cursor:pointer;${r.id === uiState.selectedRoiId ? 'background:var(--accent-soft)' : ''}" data-rsel="${r.id}">
            <td><span class="dens-lbl-edit" data-rren="${r.id}" title="${t('densRenameTip')}">${escapeAttr(r.label || ('#' + (i + 1)))}</span>${multiTag}${isRef ? ' ★' : ''}</td>
            <td>${(r.netIntDen || 0).toFixed(1)}</td>
            <td style="font-weight:700;color:${showCtrlCol ? 'var(--teal)' : 'var(--accent)'}">${relVal}</td>
            <td style="color:var(--text-muted)">${(r.groupSharePct || 0).toFixed(1)}%</td>
            <td style="white-space:nowrap">
              <button class="btn btn-sm" style="height:19px;padding:0 4px" title="${t('setRef')}" data-rref="${r.id}" data-gid="${g.id}">★</button>
              <button class="btn btn-sm btn-danger" style="height:19px;padding:0 5px" data-rdel="${r.id}">✕</button>
            </td></tr>`;

          // Bio-Rad Style Per-Band Breakdown inside this ROI (with ★ Set Ref, rename & delete per sub-band!)
          if (subBands.length >= 2 || (r.id === uiState.selectedRoiId && subBands.length >= 1 && cfg.splitBands !== false)) {
            subBands.forEach((b, bi) => {
              const isSelB = uiState.selectedBandId === b.id;
              const szTxt = b.estSize !== null ? GelAnalysis.formatSize(b.estSize, b.estUnit) : `Rf ${b.rf.toFixed(2)}`;
              const bDispName = b.name ? `${b.name}` : `#${b.index}`;
              const relDisp = (showCtrlCol && b.ctrlNorm !== null && b.ctrlNorm !== undefined) ? b.ctrlNorm.toFixed(2) : b.relQty.toFixed(2);
              tblHtml += `<tr class="dens-sub-row${isSelB ? ' active' : ''}" data-bsel="${b.id}" data-broi="${r.id}">
                <td style="padding-left:10px"><span class="dens-sub-dot" style="background:${b.color}"></span><span class="dens-lbl-edit" data-bren="${b.id}" data-broi="${r.id}" data-bidx="${bi}" title="${t('densRenameBandTip')}">${escapeAttr(bDispName)}</span>${b.isRef ? ' ★' : ''} <span style="font-size:9.5px;color:var(--text-muted)">${escapeAttr(szTxt)}</span></td>
                <td>${b.netIntDen.toFixed(1)}</td>
                <td style="font-weight:700;color:${b.isRef ? 'var(--amber)' : 'var(--accent)'}">${relDisp}</td>
                <td style="font-weight:600;color:${b.color}">${b.bandPct.toFixed(1)}%</td>
                <td style="white-space:nowrap">
                  <button class="btn btn-sm${b.isRef ? ' active' : ''}" style="height:17px;padding:0 4px;font-size:9.5px" title="${t('densSetBandRef')}" data-bref="${b.id}" data-broi="${r.id}" data-gid="${g.id}">★</button>
                  ${subBands.length > 1 ? `<button class="btn btn-sm btn-danger" style="height:17px;padding:0 4px;font-size:9.5px" data-bdel="${bi}" data-broi="${r.id}">✕</button>` : ''}
                </td>
              </tr>`;
            });
            if (r.id === uiState.selectedRoiId) {
              tblHtml += `<tr class="dens-sub-tools"><td colspan="5">
                <div style="display:flex;gap:4px;justify-content:flex-end;padding:2px 0">
                  <button class="btn btn-sm" style="height:19px;font-size:10px;padding:0 6px" data-badd="${r.id}">${t('densAddSubBand')}</button>
                  ${r.manualBands ? `<button class="btn btn-sm" style="height:19px;font-size:10px;padding:0 6px" data-bauto="${r.id}">${t('densAutoSplit')}</button>` : ''}
                </div>
              </td></tr>`;
            }
          }
        });
        tblHtml += `</tbody></table>`;
        const body = document.createElement('div');
        body.innerHTML = tblHtml;
        body.querySelectorAll('[data-rsel]').forEach(tr => tr.addEventListener('click', () => {
          uiState.selectedRoiId = tr.dataset.rsel;
          uiState.selectedBandId = null;
          appState.analysis.activeGroupId = g.id;
          renderAnalysisPanels(); requestDraw();
        }));
        body.querySelectorAll('[data-bsel]').forEach(tr => tr.addEventListener('click', () => {
          uiState.selectedRoiId = tr.dataset.broi;
          uiState.selectedBandId = tr.dataset.bsel;
          appState.analysis.activeGroupId = g.id;
          renderAnalysisPanels(); requestDraw();
        }));
        body.querySelectorAll('[data-bref]').forEach(btn => btn.addEventListener('click', (e) => {
          e.stopPropagation();
          g.refBandId = btn.dataset.bref;
          g.refRoiId = btn.dataset.broi;
          uiState.selectedRoiId = btn.dataset.broi;
          uiState.selectedBandId = btn.dataset.bref;
          GelAnalysis.recomputeAllRois(appState.analysis);
          HistoryManager.push(appState, t('densSetBandRef'));
          renderAnalysisPanels(); requestDraw();
        }));
        body.querySelectorAll('[data-bren]').forEach(sp => sp.addEventListener('dblclick', (e) => {
          e.stopPropagation();
          const roi = appState.analysis.rois.find(x => x.id === sp.dataset.broi);
          if (!roi) return;
          const bId = sp.dataset.bren;
          const bIdx = parseInt(sp.dataset.bidx, 10);
          const curObj = (roi.bands || [])[bIdx];
          const next = prompt(t('densRenameBandPrompt'), (curObj && curObj.name) || `#${bIdx + 1}`);
          if (next !== null) {
            if (!roi.bandNames) roi.bandNames = {};
            roi.bandNames[bId] = next.trim();
            roi.bandNames[bIdx] = next.trim();
            if (roi.manualBands && roi.manualBands[bIdx]) roi.manualBands[bIdx].name = next.trim();
            GelAnalysis.recomputeAllRois(appState.analysis);
            HistoryManager.push(appState, t('histDensEdit')); renderAnalysisPanels(); requestDraw();
          }
        }));
        body.querySelectorAll('[data-bdel]').forEach(btn => btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const roi = appState.analysis.rois.find(x => x.id === btn.dataset.broi);
          if (!roi || !roi.bands || roi.bands.length <= 1) return;
          const idx = parseInt(btn.dataset.bdel, 10);
          roi.manualBands = roi.bands.map(b => ({ id: b.id, y0: b.y0, y1: b.y1 }));
          roi.manualBands.splice(idx, 1);
          GelAnalysis.recomputeAllRois(appState.analysis);
          HistoryManager.push(appState, t('histDensEdit')); renderAnalysisPanels(); requestDraw();
        }));
        body.querySelectorAll('[data-badd]').forEach(btn => btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const roi = appState.analysis.rois.find(x => x.id === btn.dataset.badd);
          if (!roi) return;
          const cur = (roi.bands && roi.bands.length) ? roi.bands.map(b => ({ id: b.id, y0: b.y0, y1: b.y1 })) : [{ id: uid('sb'), y0: 0, y1: 1 }];
          // Split the tallest existing sub-band in half
          let bestI = 0, bestH = -1;
          cur.forEach((b, idx) => { const h = b.y1 - b.y0; if (h > bestH) { bestH = h; bestI = idx; } });
          const target = cur[bestI];
          const mid = +((target.y0 + target.y1) / 2).toFixed(4);
          cur.splice(bestI, 1, { id: target.id, y0: target.y0, y1: mid }, { id: uid('sb'), y0: mid, y1: target.y1 });
          roi.manualBands = cur;
          GelAnalysis.recomputeAllRois(appState.analysis);
          HistoryManager.push(appState, t('histDensEdit')); renderAnalysisPanels(); requestDraw();
        }));
        body.querySelectorAll('[data-bauto]').forEach(btn => btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const roi = appState.analysis.rois.find(x => x.id === btn.dataset.bauto);
          if (!roi) return;
          roi.manualBands = null;
          GelAnalysis.recomputeAllRois(appState.analysis);
          HistoryManager.push(appState, t('histDensEdit')); renderAnalysisPanels(); requestDraw();
        }));
        body.querySelectorAll('[data-rren]').forEach(sp => sp.addEventListener('dblclick', (e) => {
          e.stopPropagation();
          const roi = appState.analysis.rois.find(x => x.id === sp.dataset.rren);
          if (!roi) return;
          const next = prompt(t('densRenamePrompt'), roi.label || '');
          if (next !== null && next.trim()) {
            roi.label = next.trim(); HistoryManager.push(appState, t('histDensEdit')); renderAnalysisPanels(); requestDraw();
          }
        }));
        body.querySelectorAll('[data-rref]').forEach(btn => btn.addEventListener('click', (e) => {
          e.stopPropagation();
          g.refRoiId = btn.dataset.rref;
          g.refBandId = null;
          GelAnalysis.recomputeAllRois(appState.analysis); HistoryManager.push(appState, t('histDensEdit')); renderAnalysisPanels(); requestDraw();
        }));
        body.querySelectorAll('[data-rdel]').forEach(btn => btn.addEventListener('click', (e) => {
          e.stopPropagation();
          appState.analysis.rois = appState.analysis.rois.filter(r => r.id !== btn.dataset.rdel);
          if (uiState.selectedRoiId === btn.dataset.rdel) { uiState.selectedRoiId = null; uiState.selectedBandId = null; }
          GelAnalysis.recomputeAllRois(appState.analysis); HistoryManager.push(appState, t('histDensEdit')); renderAnalysisPanels(); requestDraw();
        }));
        card.appendChild(body);
      } else {
        const empty = document.createElement('div');
        empty.className = 'section-note';
        empty.style.margin = '4px 0 0';
        empty.textContent = t('densGroupEmpty');
        card.appendChild(empty);
      }
      densWrap.appendChild(card);
    });

    // Manual BG ROIs section (if any)
    const bgRois = rois.filter(r => r.isBg);
    if (bgRois.length) {
      const bgCard = document.createElement('div');
      bgCard.className = 'dens-group-card';
      bgCard.style.borderLeftColor = '#06b6d4';
      let html = `<div class="dens-group-head"><span style="font-size:11px;font-weight:700;color:#06b6d4">${t('densBgBoxesTitle')} (${bgRois.length})</span></div>`;
      html += `<table class="data-table"><thead><tr><th>BG</th><th>Area</th><th>Mean</th><th></th></tr></thead><tbody>`;
      bgRois.forEach((r, i) => {
        html += `<tr style="cursor:pointer;${r.id === uiState.selectedRoiId ? 'background:var(--accent-soft)' : ''}" data-rsel="${r.id}">
          <td>${escapeAttr(r.label || `BG${i + 1}`)}</td>
          <td>${r.pxCount || 0}px</td>
          <td>${((r.rawMean || 0) * 100).toFixed(1)}%</td>
          <td><button class="btn btn-sm btn-danger" style="height:19px;padding:0 5px" data-rdel="${r.id}">✕</button></td>
        </tr>`;
      });
      html += `</tbody></table>`;
      bgCard.innerHTML = html;
      bgCard.querySelectorAll('[data-rsel]').forEach(tr => tr.addEventListener('click', () => {
        uiState.selectedRoiId = tr.dataset.rsel; renderAnalysisPanels(); requestDraw();
      }));
      bgCard.querySelectorAll('[data-rdel]').forEach(btn => btn.addEventListener('click', (e) => {
        e.stopPropagation();
        appState.analysis.rois = appState.analysis.rois.filter(r => r.id !== btn.dataset.rdel);
        if (uiState.selectedRoiId === btn.dataset.rdel) uiState.selectedRoiId = null;
        GelAnalysis.recomputeAllRois(appState.analysis); HistoryManager.push(appState, t('histDensEdit')); renderAnalysisPanels(); requestDraw();
      }));
      densWrap.appendChild(bgCard);
    }

    if ($('densTableModal') && $('densTableModal').classList.contains('open')) {
      renderDensTableModal();
    }
  }

  function renderDensTableModal() {
    const body = $('densModalBody');
    if (!body) return;
    GelAnalysis.ensureDensState(appState.analysis);
    const groups = appState.analysis.groups || [];
    const rois = appState.analysis.rois || [];
    const cfg = appState.analysis.densConfig;
    const signalRois = rois.filter(r => !r.isBg);

    if (!signalRois.length) {
      body.innerHTML = `<div class="section-note" style="padding:18px;text-align:center">${t('noRois')}</div>`;
      return;
    }

    let html = `<div style="font-size:11.5px;color:var(--text-muted);margin-bottom:8px">
      ${t('densSource')}: <strong>${cfg.source === 'raw' ? t('densSrcRaw') : t('densSrcProc')}</strong> ·
      ${t('densBgMode')}: <strong>${cfg.bgMode}</strong> ·
      ${t('densPolarity')}: <strong>${cfg.polarity}</strong>
    </div>`;

    html += `<div class="biorad-table-scroll"><table class="data-table biorad-table">
      <thead><tr>
        <th>${t('densModalColGroup')}</th>
        <th>${t('densModalColRoi')}</th>
        <th>Band</th>
        <th>Est. Size</th>
        <th>Rf</th>
        <th>Area (px)</th>
        <th>Raw Vol</th>
        <th>BG Vol</th>
        <th>Adj. Vol (Net)</th>
        <th>Band %</th>
        <th>Rel. Qty</th>
        <th>N/Ctrl</th>
        <th>Ref</th>
      </tr></thead><tbody>`;

    for (const g of groups) {
      const gRois = rois.filter(r => !r.isBg && r.groupId === g.id);
      for (const r of gRois) {
        const bands = (r.bands && r.bands.length) ? r.bands : [{
          id: `${r.id}_b1`, index: 1, name: '', isRef: r.id === g.refRoiId, estSize: null, estUnit: '', rf: +(r.y + r.h / 2).toFixed(3),
          areaPx: r.pxCount || 0, rawIntDen: r.rawIntDen || 0, bgTotal: r.bgTotal || 0,
          netIntDen: r.netIntDen || 0, bandPct: 100, relQty: r.groupRel || 0, ctrlNorm: r.ctrlNorm, color: g.color
        }];
        bands.forEach((b) => {
          const szTxt = b.estSize !== null ? GelAnalysis.formatSize(b.estSize, b.estUnit) : '—';
          const normTxt = (b.ctrlNorm !== null && b.ctrlNorm !== undefined) ? b.ctrlNorm.toFixed(3) : ((r.ctrlNorm !== null && r.ctrlNorm !== undefined) ? r.ctrlNorm.toFixed(3) : '—');
          const bTitle = b.name ? `#${b.index} ${b.name}` : `#${b.index}`;
          html += `<tr${b.isRef ? ' style="background:var(--accent-soft)"' : ''}>
            <td><span class="dens-grp-dot" style="display:inline-block;margin-right:5px;background:${escapeAttr(g.color)}"></span>${escapeAttr(g.name)}</td>
            <td style="font-weight:600">${escapeAttr(r.label || '')}</td>
            <td><span class="dens-sub-dot" style="background:${b.color}"></span>${escapeAttr(bTitle)}${b.isRef ? ' ★' : ''}</td>
            <td style="color:var(--teal);font-weight:600">${escapeAttr(szTxt)}</td>
            <td>${b.rf.toFixed(3)}</td>
            <td>${b.areaPx}</td>
            <td>${b.rawIntDen.toFixed(1)}</td>
            <td style="color:var(--text-muted)">${b.bgTotal.toFixed(1)}</td>
            <td style="font-weight:700;color:var(--text)">${b.netIntDen.toFixed(1)}</td>
            <td style="font-weight:700;color:${b.color}">${b.bandPct.toFixed(1)}%</td>
            <td style="color:var(--accent);font-weight:600">${b.relQty.toFixed(3)}</td>
            <td style="color:var(--teal);font-weight:600">${normTxt}</td>
            <td><button class="btn btn-sm${b.isRef ? ' active' : ''}" style="height:20px;padding:0 6px" title="${t('densSetBandRef')}" data-mbref="${b.id}" data-mbroi="${r.id}" data-mbgid="${g.id}">★</button></td>
          </tr>`;
        });
      }
    }
    html += `</tbody></table></div>`;
    body.innerHTML = html;
    body.querySelectorAll('[data-mbref]').forEach(btn => btn.addEventListener('click', () => {
      const grp = groups.find(x => x.id === btn.dataset.mbgid);
      if (!grp) return;
      grp.refBandId = btn.dataset.mbref;
      grp.refRoiId = btn.dataset.mbroi;
      uiState.selectedRoiId = btn.dataset.mbroi;
      uiState.selectedBandId = btn.dataset.mbref;
      GelAnalysis.recomputeAllRois(appState.analysis);
      HistoryManager.push(appState, t('densSetBandRef'));
      renderAnalysisPanels(); requestDraw();
    }));
  }

  function syncAllUI() {
    syncAdjustUI();
    syncWbStackUI();
    syncChannelsUI();
    syncAnnotateUI();
    renderAnalysisPanels();
    updateDocActionButtons();
  }

  // --- Hit Testing ---
  function hitTestCanvas(fx, fy) {
    if (!currentLayout) return null;
    const { block, gelX, gelY, gelW, gelH } = currentLayout;
    const tol = 10 / uiState.zoom;
    const fontFam = appState.layout.fontFamily || 'Arial, Helvetica, sans-serif';

    if (uiState.tool === 'crop' && uiState.tempCrop) {
      const c = uiState.tempCrop;
      const cx = gelX + c.x * gelW, cy = gelY + c.y * gelH, cw = c.w * gelW, ch = c.h * gelH;
      const pts = [
        ['nw', cx, cy], ['n', cx + cw / 2, cy], ['ne', cx + cw, cy],
        ['w', cx, cy + ch / 2], ['e', cx + cw, cy + ch / 2],
        ['sw', cx, cy + ch], ['s', cx + cw / 2, cy + ch], ['se', cx + cw, cy + ch]
      ];
      for (const [handle, hx, hy] of pts) if (Math.hypot(fx - hx, fy - hy) <= tol * 1.3) return { kind: 'cropHandle', handle };
      if (fx >= cx && fx <= cx + cw && fy >= cy && fy <= cy + ch) return { kind: 'cropMove' };
      return null;
    }

    if (uiState.compareRaw && !block.isCollage) {
      const sx = gelX + gelW * uiState.compareSplit;
      if (Math.abs(fx - sx) <= tol * 1.2 && fy >= gelY && fy <= gelY + gelH) return { kind: 'compareSplit' };
    }

    const p0 = block.rects[0];
    if ((uiState.tool === 'lane' || appState.lanes.showGuides) && (appState.lanes.enabled || appState.matrix.enabled)) {
      const laneXs = getLanePositions(appState.lanes);
      for (let i = 0; i < laneXs.length; i++) {
        const lx = gelX + p0.rx + laneXs[i] * p0.rw;
        if (Math.abs(fx - lx) <= tol * 1.1 && fy >= gelY + p0.ry && fy <= gelY + p0.ry + p0.rh) return { kind: 'laneHandle', index: i };
      }
    }

    // 1. Free Annotations (highest z-order in select tool)
    if (uiState.tool === 'select') {
      for (let i = appState.annotations.length - 1; i >= 0; i--) {
        const an = appState.annotations[i];
        const x1 = gelX + an.x * gelW, y1 = gelY + an.y * gelH;
        const x2 = gelX + (an.x2 ?? an.x) * gelW, y2 = gelY + (an.y2 ?? an.y) * gelH;
        if (an.type === 'pointer') {
          const pg = GelRenderer.resolvePointerGeom(an, gelX, gelY, gelW, gelH);
          if (Math.hypot(fx - pg.tipX, fy - pg.tipY) <= tol * 1.3) return { kind: 'annoEnd1', anno: an };
          if (Math.hypot(fx - pg.tailX, fy - pg.tailY) <= tol * 1.3) return { kind: 'annoEnd2', anno: an };
          const fs = an.fontSize || 13;
          const tw = GelRenderer.measureTextW(an.text || 'Target', `${an.bold ? 'bold ' : ''}${fs}px ${fontFam}`);
          const tx0 = pg.onRight ? pg.tailX + 4 : pg.tailX - 6 - tw;
          const tx1 = pg.onRight ? pg.tailX + 8 + tw : pg.tailX - 4;
          if (fx >= tx0 - 4 && fx <= tx1 + 4 && Math.abs(fy - pg.tailY) <= fs * 0.75 + 4) {
            return { kind: 'annoMove', anno: an, box: { x: tx0 - 2, y: pg.tailY - fs * 0.7, w: (tx1 - tx0) + 4, h: fs * 1.4 } };
          }
          // Distance to pointer segment
          const dx = pg.tipX - pg.tailX, dy = pg.tipY - pg.tailY;
          const len2 = dx * dx + dy * dy || 1;
          const tProj = Math.max(0, Math.min(1, ((fx - pg.tailX) * dx + (fy - pg.tailY) * dy) / len2));
          const px = pg.tailX + tProj * dx, py = pg.tailY + tProj * dy;
          if (Math.hypot(fx - px, fy - py) <= tol) return { kind: 'annoMove', anno: an };
        } else if (an.type === 'arrow' || an.type === 'rect') {
          if (Math.hypot(fx - x1, fy - y1) <= tol * 1.3) return { kind: 'annoEnd1', anno: an };
          if (Math.hypot(fx - x2, fy - y2) <= tol * 1.3) return { kind: 'annoEnd2', anno: an };
          const bx0 = Math.min(x1, x2) - tol, bx1 = Math.max(x1, x2) + tol;
          const by0 = Math.min(y1, y2) - tol, by1 = Math.max(y1, y2) + tol;
          if (fx >= bx0 && fx <= bx1 && fy >= by0 && fy <= by1) return { kind: 'annoMove', anno: an };
        } else if (an.type === 'text') {
          const fs = an.fontSize || 15;
          const tw = Math.max(24, GelRenderer.measureTextW(an.text || 'Label', `${an.bold ? 'bold ' : ''}${fs}px ${fontFam}`));
          const th = fs * 1.35;
          if (Math.abs(fx - x1) <= tw / 2 + 6 && Math.abs(fy - y1) <= th / 2 + 5) {
            return { kind: 'annoMove', anno: an, box: { x: x1 - tw / 2 - 4, y: y1 - th / 2 - 2, w: tw + 8, h: th + 4 } };
          }
        } else {
          if (Math.abs(fx - x1) <= 18 + tol && Math.abs(fy - y1) <= 18 + tol) return { kind: 'annoMove', anno: an };
        }
      }
    }

    // 2. Densitometry ROIs (Sub-band split handles + 8-handle resize on selected ROI + move)
    if (uiState.tool === 'select' || uiState.tool === 'dens') {
      if (currentLayout.subBandHandleHitBoxes && currentLayout.subBandHandleHitBoxes.length) {
        for (const sh of currentLayout.subBandHandleHitBoxes) {
          if (fx >= sh.x + 6 && fx <= sh.x + sh.w - 6 && Math.abs(fy - sh.y) <= Math.max(5, tol * 0.65)) {
            return { kind: 'subBandHandle', roi: sh.roi, bandIdx: sh.bandIdx, edge: sh.edge };
          }
        }
      }
      const selRoi = appState.analysis.rois.find(r => r.id === uiState.selectedRoiId);
      if (selRoi) {
        const rx = gelX + p0.rx + selRoi.x * p0.rw, ry = gelY + p0.ry + selRoi.y * p0.rh;
        const rw = selRoi.w * p0.rw, rh = selRoi.h * p0.rh;
        const hPts = [
          ['nw', rx, ry], ['n', rx + rw / 2, ry], ['ne', rx + rw, ry],
          ['w', rx, ry + rh / 2], ['e', rx + rw, ry + rh / 2],
          ['sw', rx, ry + rh], ['s', rx + rw / 2, ry + rh], ['se', rx + rw, ry + rh]
        ];
        for (const [handle, hx, hy] of hPts) {
          if (Math.hypot(fx - hx, fy - hy) <= tol * 1.15) return { kind: 'roiHandle', roi: selRoi, handle };
        }
      }
      for (let i = appState.analysis.rois.length - 1; i >= 0; i--) {
        const r = appState.analysis.rois[i];
        const rx = gelX + p0.rx + r.x * p0.rw, ry = gelY + p0.ry + r.y * p0.rh;
        if (fx >= rx && fx <= rx + r.w * p0.rw && fy >= ry - 15 && fy <= ry + r.h * p0.rh) return { kind: 'roiMove', roi: r };
      }
    }

    // 3. Direct Draggable Labels (Lane labels, Matrix titles, Brackets, Marker unit headers, Multi-Channel titles)
    if (uiState.tool === 'select' || uiState.tool === 'lane') {
      // Lane labels (directly draggable on canvas!)
      if (currentLayout.laneHitBoxes) {
        for (const box of currentLayout.laneHitBoxes) {
          if (fx >= box.x && fx <= box.x + box.w && fy >= box.y && fy <= box.y + box.h) {
            return { kind: 'laneLabel', laneIdx: box.laneIdx, panel: box.panel, isBottom: box.isBottom, box };
          }
        }
      }
      // Matrix row titles (drag X/Y to reposition matrix titles & block!)
      if (currentLayout.matrixTitleHitBoxes) {
        for (const box of currentLayout.matrixTitleHitBoxes) {
          if (fx >= box.x && fx <= box.x + box.w && fy >= box.y && fy <= box.y + box.h) {
            return { kind: 'matrixTitle', rowIdx: box.rowIdx, box };
          }
        }
      }
      // Direct canvas click-to-toggle on Treatment Matrix cells
      if (currentLayout.matrixHitBoxes) {
        for (const box of currentLayout.matrixHitBoxes) {
          if (fx >= box.x && fx <= box.x + box.w && fy >= box.y && fy <= box.y + box.h) {
            return { kind: 'matrixCell', rowIdx: box.rowIdx, laneIdx: box.laneIdx, box };
          }
        }
      }
      // Group brackets (freely draggable!)
      if (currentLayout.bracketHitBoxes) {
        for (const box of currentLayout.bracketHitBoxes) {
          if (fx >= box.x && fx <= box.x + box.w && fy >= box.y && fy <= box.y + box.h) {
            return { kind: 'bracket', bracket: box.bracket, idx: box.idx, box };
          }
        }
      }
      // Multi-channel panel titles
      if (currentLayout.mcTitleHitBoxes) {
        for (const box of currentLayout.mcTitleHitBoxes) {
          if (fx >= box.x && fx <= box.x + box.w && fy >= box.y && fy <= box.y + box.h) {
            return { kind: 'mcTitle', chId: box.chId, isMerge: box.isMerge, box };
          }
        }
      }
      // WB Stack antibody panel titles (dblclick to rename!)
      if (currentLayout.wbTitleHitBoxes) {
        for (const box of currentLayout.wbTitleHitBoxes) {
          if (fx >= box.x && fx <= box.x + box.w && fy >= box.y && fy <= box.y + box.h) {
            return { kind: 'wbTitle', panelId: box.panelId, box };
          }
        }
      }
    }

    // 4. Marker Rulers (Unit Header + Band Ticks/Labels)
    if (uiState.tool === 'select' || uiState.tool === 'marker') {
      if (currentLayout.markerUnitHitBoxes) {
        for (const box of currentLayout.markerUnitHitBoxes) {
          if (fx >= box.x && fx <= box.x + box.w && fy >= box.y && fy <= box.y + box.h) {
            return { kind: 'markerUnit', marker: box.marker, box };
          }
        }
      }
      const hitTestMarkerSet = (mkList, panelsForMk, wbPanelId = null) => {
        for (const mk of mkList) {
          const isRight = mk.side === 'right';
          const sign = isRight ? 1 : -1;
          const edgeX = (isRight ? gelX + gelW : gelX) + sign * (mk.offsetX || 0);
          const xMin = isRight ? edgeX - 8 : edgeX - 115;
          const xMax = isRight ? edgeX + 115 : edgeX + 8;
          if (fx >= xMin && fx <= xMax) {
            for (const mp of panelsForMk) {
              for (const b of mk.bands) {
                if (b.y < -0.005 || b.y > 1.005) continue;
                const by = gelY + mp.ry + b.y * mp.rh;
                if (Math.abs(fy - by) <= Math.max(9, tol)) {
                  const tickLen = mk.tickLength || 7;
                  const fs = mk.fontSize || 13;
                  const tw = GelRenderer.measureTextW(b.label || String(b.value), `bold ${fs}px ${fontFam}`);
                  const bx = isRight ? (edgeX - 2) : (edgeX - tickLen - 7 - tw);
                  const bw = tickLen + tw + 10;
                  return { kind: 'markerBand', marker: mk, band: b, panel: mp, wbPanelId, box: { x: bx, y: by - fs * 0.65, w: bw, h: fs * 1.3 } };
                }
              }
            }
          }
        }
        return null;
      };

      if (block.mode === 'wbStack') {
        for (const mp of block.rects) {
          const mh = hitTestMarkerSet(mp.panelMarkers || [], [mp], mp.id);
          if (mh) return mh;
        }
      } else {
        const markerPanels = block.mode === 'vertical' ? block.rects : [p0];
        const mh = hitTestMarkerSet(appState.markers, markerPanels, null);
        if (mh) return mh;
      }
    }

    // 5. WB Stack Panel Click-to-Select Active Strip (lowest priority in select mode)
    if (uiState.tool === 'select' && block.mode === 'wbStack' && currentLayout.wbPanelHitBoxes) {
      for (const box of currentLayout.wbPanelHitBoxes) {
        if (fx >= box.x && fx <= box.x + box.w && fy >= box.y && fy <= box.y + box.h) {
          return { kind: 'wbPanel', panelId: box.panelId };
        }
      }
    }

    return null;
  }

  function cursorForHit(hit) {
    if (!hit) {
      if (uiState.tool === 'pan') return 'grab';
      if (['arrow', 'triangle', 'pointer', 'rect', 'text', 'dens', 'measureBand'].includes(uiState.tool)) return 'crosshair';
      return 'default';
    }
    if (hit.kind === 'cropHandle' || hit.kind === 'roiHandle') {
      const m = { nw: 'nwse-resize', se: 'nwse-resize', ne: 'nesw-resize', sw: 'nesw-resize', n: 'ns-resize', s: 'ns-resize', e: 'ew-resize', w: 'ew-resize' };
      return m[hit.handle] || 'move';
    }
    if (hit.kind === 'compareSplit' || hit.kind === 'laneHandle' || hit.kind === 'laneLabel') return 'ew-resize';
    if (hit.kind === 'markerBand' || hit.kind === 'mcTitle' || hit.kind === 'subBandHandle') return 'ns-resize';
    if (hit.kind === 'matrixCell') return 'pointer';
    if (hit.kind === 'wbPanel') return hit.panelId !== appState.wbStack.activePanelId ? 'pointer' : 'default';
    if (['wbTitle', 'matrixTitle', 'bracket', 'markerUnit', 'annoMove', 'annoEnd1', 'annoEnd2', 'roiMove', 'cropMove'].includes(hit.kind)) return 'grab';
    return 'default';
  }

  // --- Main Canvas Pointer Events ---
  mainCanvas.addEventListener('pointerdown', (e) => {
    if (!ImagePipeline.getSource() || !currentLayout) return;
    mainCanvas.setPointerCapture(e.pointerId);
    const pt = screenToFigure(e.clientX, e.clientY);
    const { block, gelX, gelY, gelW, gelH } = currentLayout;
    const p0 = block.rects[0];
    const nx = (pt.x - gelX) / gelW, ny = (pt.y - gelY) / gelH;
    const pnx = (pt.x - (gelX + p0.rx)) / p0.rw, pny = (pt.y - (gelY + p0.ry)) / p0.rh;

    if (e.button === 1 || spaceDown || uiState.tool === 'pan') {
      drag = { kind: 'pan', startSX: pt.sx, startSY: pt.sy, origPanX: uiState.panX, origPanY: uiState.panY };
      return;
    }

    if (uiState.tool === 'measureBand') {
      const est = GelAnalysis.estimateSize(pny, getActiveEditTarget(appState).markers);
      if (!est) { toast(t('needMarkerToast'), 3000); return; }
      appState.analysis.measurements.push({
        id: uid('ms'), x: Math.max(0, Math.min(1, pnx)), y: Math.max(0, Math.min(1, pny)),
        size: est.size, unit: est.unit
      });
      renderAnalysisPanels(); requestDraw(); return;
    }

    const hit = hitTestCanvas(pt.x, pt.y);
    if (hit) {
      if (hit.kind === 'cropHandle' || hit.kind === 'cropMove') {
        drag = { ...hit, startNX: nx, startNY: ny, origCrop: { ...uiState.tempCrop } }; return;
      }
      if (hit.kind === 'compareSplit') { drag = { kind: 'compareSplit' }; return; }
      if (hit.kind === 'laneHandle') {
        const l = appState.lanes;
        const origXs = getLanePositions(l).slice();
        const moveAll = e.shiftKey || l.alignMode === 'all';
        uiState.activeDragLaneIdx = moveAll ? -1 : hit.index;
        drag = { kind: 'laneHandle', index: hit.index, moveAll, startPNX: pnx, origXs };
        requestDraw(); return;
      }
      if (hit.kind === 'laneLabel') {
        const l = appState.lanes;
        const perOff = l.labelOffsets || {};
        const curPer = perOff[hit.laneIdx] || { dx: 0, dy: 0 };
        const origXs = getLanePositions(l).slice();
        const moveAll = e.shiftKey || l.alignMode === 'all';
        uiState.activeDragLaneIdx = e.altKey ? hit.laneIdx : (moveAll ? -1 : hit.laneIdx);
        drag = {
          kind: 'laneLabel', laneIdx: hit.laneIdx, panel: hit.panel || p0,
          altIndividual: !!e.altKey, moveAll,
          startGelX: pt.x - gelX, startGelY: pt.y - gelY,
          origXs, origPerDx: curPer.dx || 0, origPerDy: curPer.dy || 0
        };
        $('canvasStage').style.cursor = e.altKey ? 'grabbing' : 'ew-resize';
        requestDraw(); return;
      }
      if (hit.kind === 'matrixTitle') {
        drag = {
          kind: 'matrixTitle', rowIdx: hit.rowIdx,
          startGelX: pt.x - gelX, startGelY: pt.y - gelY,
          origTitleOffsetX: appState.matrix.titleOffsetX || 0,
          origOffsetY: appState.matrix.offsetY || 0
        };
        $('canvasStage').style.cursor = 'grabbing';
        return;
      }
      if (hit.kind === 'bracket') {
        drag = {
          kind: 'bracket', bracket: hit.bracket,
          startGelX: pt.x - gelX, startGelY: pt.y - gelY,
          origOffX: hit.bracket.offsetX || 0,
          origOffY: hit.bracket.offsetY || 0
        };
        $('canvasStage').style.cursor = 'grabbing';
        return;
      }
      if (hit.kind === 'mcTitle') {
        drag = {
          kind: 'mcTitle',
          startGelY: pt.y - gelY,
          origOffY: appState.multichannel.titleOffsetY || 0
        };
        $('canvasStage').style.cursor = 'grabbing';
        return;
      }
      if (hit.kind === 'markerUnit') {
        uiState.activeMarkerId = hit.marker.id;
        drag = {
          kind: 'markerUnit', marker: hit.marker,
          startGelX: pt.x - gelX, startGelY: pt.y - gelY,
          origOffX: hit.marker.unitOffsetX || 0,
          origOffY: hit.marker.unitOffsetY || 0
        };
        renderMarkerEditor();
        $('canvasStage').style.cursor = 'grabbing';
        return;
      }
      if (hit.kind === 'subBandHandle') {
        const roi = hit.roi;
        if (!roi.manualBands) {
          roi.manualBands = (roi.bands || []).map(b => ({ id: b.id, y0: b.y0, y1: b.y1 }));
        }
        uiState.selectedRoiId = roi.id;
        uiState.selectedBandId = roi.manualBands[hit.bandIdx]?.id || null;
        drag = { kind: 'subBandHandle', roi, bandIdx: hit.bandIdx, edge: hit.edge };
        $('canvasStage').style.cursor = 'ns-resize';
        return;
      }
      if (hit.kind === 'matrixCell') {
        const l = appState.lanes;
        const origXs = getLanePositions(l).slice();
        const moveAll = e.shiftKey || l.alignMode === 'all';
        drag = {
          kind: 'matrixCellOrLane', rowIdx: hit.rowIdx, laneIdx: hit.laneIdx,
          shiftKey: e.shiftKey, startSX: pt.sx, startGelX: pt.x - gelX,
          panel: p0, origXs, moveAll, dragged: false
        };
        return;
      }
      if (hit.kind === 'markerBand') {
        if (hit.wbPanelId && appState.wbStack.activePanelId !== hit.wbPanelId) {
          appState.wbStack.activePanelId = hit.wbPanelId;
          syncAdjustUI(); syncWbStackUI();
        }
        uiState.activeMarkerId = hit.marker.id;
        uiState.activeDragGuideY = hit.band.y;
        drag = {
          kind: 'markerBand', marker: hit.marker, band: hit.band, panel: hit.panel,
          startGelX: pt.x - gelX, origMkOffX: hit.marker.offsetX || 0
        };
        renderMarkerEditor(); requestDraw(); return;
      }
      if (hit.kind === 'wbTitle') {
        if (appState.wbStack.activePanelId !== hit.panelId) {
          appState.wbStack.activePanelId = hit.panelId;
          uiState.activeMarkerId = getActiveEditTarget(appState).markers[0]?.id || null;
          syncAllUI();
          reprocessAndDraw(false);
        }
        drag = {
          kind: 'wbTitle',
          startGelX: pt.x - gelX, startGelY: pt.y - gelY,
          origOffX: appState.wbStack.titleOffsetX || 0,
          origOffY: appState.wbStack.titleOffsetY || 0,
          dragged: false
        };
        $('canvasStage').style.cursor = 'grabbing';
        return;
      }
      if (hit.kind === 'wbPanel') {
        if (appState.wbStack.activePanelId !== hit.panelId) {
          appState.wbStack.activePanelId = hit.panelId;
          uiState.activeMarkerId = getActiveEditTarget(appState).markers[0]?.id || null;
          syncAllUI();
          reprocessAndDraw(false);
        }
        return;
      }
      if (hit.kind === 'roiHandle') {
        uiState.selectedRoiId = hit.roi.id;
        drag = {
          kind: 'roiHandle', roi: hit.roi, handle: hit.handle,
          startNX: pnx, startNY: pny,
          origRoi: { x: hit.roi.x, y: hit.roi.y, w: hit.roi.w, h: hit.roi.h }
        };
        renderAnalysisPanels(); requestDraw(); return;
      }
      if (hit.kind === 'roiMove') {
        uiState.selectedRoiId = hit.roi.id;
        if (!hit.roi.isBg && hit.roi.groupId) appState.analysis.activeGroupId = hit.roi.groupId;
        drag = { kind: 'roiMove', roi: hit.roi, startNX: pnx, startNY: pny, origX: hit.roi.x, origY: hit.roi.y };
        renderAnalysisPanels(); requestDraw(); return;
      }
      if (hit.kind === 'annoMove' || hit.kind === 'annoEnd1' || hit.kind === 'annoEnd2') {
        uiState.selectedAnnoId = hit.anno.id;
        drag = {
          kind: hit.kind, anno: hit.anno, startNX: nx, startNY: ny,
          origX: hit.anno.x, origY: hit.anno.y, origX2: hit.anno.x2 ?? hit.anno.x, origY2: hit.anno.y2 ?? hit.anno.y
        };
        renderAnnoInspector(); requestDraw(); return;
      }
    }

    const defaultCol = appState.layout.bgColor === '#000000' ? '#facc15' : '#dc2626';
    if (uiState.tool === 'arrow' || uiState.tool === 'rect') {
      const an = { id: uid('an'), type: uiState.tool, x: nx, y: ny, x2: nx, y2: ny, color: defaultCol, strokeWidth: 2, dashed: uiState.tool === 'rect' };
      appState.annotations.push(an); uiState.selectedAnnoId = an.id;
      drag = { kind: 'annoEnd2', anno: an, isNew: true };
      renderAnnoInspector(); requestDraw(); return;
    }
    if (uiState.tool === 'pointer') {
      const onRight = nx >= 0.5;
      const an = {
        id: uid('an'), type: 'pointer',
        x: Math.max(0.02, Math.min(0.98, nx)), y: Math.max(0.02, Math.min(0.98, ny)),
        x2: onRight ? 1.04 : -0.04, y2: Math.max(0.02, Math.min(0.98, ny)),
        text: currentLang === 'zh' ? '目标蛋白' : 'Target',
        color: appState.layout.textColor || '#111111', strokeWidth: 1.8, fontSize: 13, bold: true
      };
      appState.annotations.push(an); uiState.selectedAnnoId = an.id;
      HistoryManager.push(appState, `${t('histAnnoAdd')}: Pointer`); switchTab('annotate'); renderAnnoInspector(); setTool('select'); requestDraw(); return;
    }
    if (uiState.tool === 'triangle') {
      const an = { id: uid('an'), type: 'triangle', x: nx, y: ny, dir: 'right', color: defaultCol, strokeWidth: 2 };
      appState.annotations.push(an); uiState.selectedAnnoId = an.id;
      HistoryManager.push(appState, `${t('histAnnoAdd')}: Triangle`); switchTab('annotate'); renderAnnoInspector(); requestDraw(); return;
    }
    if (uiState.tool === 'text') {
      const txt = prompt(currentLang === 'zh' ? '输入文字标签：' : 'Enter text label:', 'Label');
      if (txt && txt.trim()) {
        const an = { id: uid('an'), type: 'text', x: nx, y: ny, text: txt.trim(), color: appState.layout.textColor || '#111111', fontSize: 15, bold: true };
        appState.annotations.push(an); uiState.selectedAnnoId = an.id;
        HistoryManager.push(appState, `${t('histAnnoAdd')}: ${txt.trim()}`); switchTab('annotate'); renderAnnoInspector(); requestDraw();
      }
      return;
    }
    if (uiState.tool === 'dens') {
      GelAnalysis.ensureDensState(appState.analysis);
      const isBg = !!uiState.densDrawBgMode;
      const bgCount = appState.analysis.rois.filter(r => r.isBg).length;
      const grpId = isBg ? null : appState.analysis.activeGroupId;
      const sx = Math.max(0, Math.min(0.98, pnx));
      const sy = Math.max(0, Math.min(0.98, pny));
      const roi = {
        id: uid('roi'),
        label: isBg ? `BG${bgCount + 1}` : getAutoBandLabel(grpId, sx),
        groupId: grpId,
        isBg,
        x: sx, y: sy,
        w: 0.02, h: 0.02, netIntDen: 0, relative: 1
      };
      if (isBg && appState.analysis.densConfig.bgMode !== 'manualRoi') {
        appState.analysis.densConfig.bgMode = 'manualRoi';
      }
      appState.analysis.rois.push(roi); uiState.selectedRoiId = roi.id;
      drag = { kind: 'roiDraw', roi, startNX: roi.x, startNY: roi.y };
      requestDraw(); return;
    }
    if (uiState.tool === 'select') {
      uiState.selectedAnnoId = null;
      renderAnnoInspector(); requestDraw();
    }
  });

  mainCanvas.addEventListener('pointermove', (e) => {
    if (!ImagePipeline.getSource() || !currentLayout) return;
    const pt = screenToFigure(e.clientX, e.clientY);
    const { block, gelX, gelY, gelW, gelH } = currentLayout;
    const p0 = block.rects[0];
    const nx = (pt.x - gelX) / gelW, ny = (pt.y - gelY) / gelH;
    const pnx = (pt.x - (gelX + p0.rx)) / p0.rw, pny = (pt.y - (gelY + p0.ry)) / p0.rh;

    if (pnx >= 0 && pnx <= 1 && pny >= 0 && pny <= 1) {
      const sample = ImagePipeline.sampleIntensityAt(pnx, pny);
      if (sample) {
        $('stCursorPos').textContent = `X:${sample.px} Y:${sample.py}`;
        $('stPixelVal').textContent = `I:${Math.round(sample.val * sample.rawMax)} (${Math.round(sample.val * 100)}%)`;
      }
      const est = GelAnalysis.estimateSize(pny, getActiveEditTarget(appState).markers);
      $('stEstSize').textContent = est ? `≈ ${GelAnalysis.formatSize(est.size, est.unit)}` : '';
    } else {
      $('stEstSize').textContent = '';
    }

    if (!drag) {
      const hit = hitTestCanvas(pt.x, pt.y);
      $('canvasStage').style.cursor = spaceDown ? 'grab' : cursorForHit(hit);
      const prevKey = uiState.hoverHit ? `${uiState.hoverHit.kind}:${uiState.hoverHit.laneIdx ?? uiState.hoverHit.rowIdx ?? uiState.hoverHit.idx ?? ''}` : '';
      const nextKey = (hit && hit.box) ? `${hit.kind}:${hit.laneIdx ?? hit.rowIdx ?? hit.idx ?? ''}` : '';
      uiState.hoverHit = (hit && hit.box) ? hit : null;
      if (prevKey !== nextKey) requestDraw();
      return;
    }

    if (drag.kind === 'pan') {
      uiState.panX = drag.origPanX + (pt.sx - drag.startSX);
      uiState.panY = drag.origPanY + (pt.sy - drag.startSY);
      requestDraw(); return;
    }
    if (drag.kind === 'compareSplit') { uiState.compareSplit = Math.max(0.05, Math.min(0.95, nx)); requestDraw(); return; }
    if (drag.kind === 'matrixCellOrLane') {
      if (!drag.dragged && Math.abs(pt.sx - drag.startSX) < 5) return;
      drag.dragged = true;
      const l = appState.lanes;
      const dxPx = (pt.x - gelX) - drag.startGelX;
      const panel = drag.panel || p0;
      const dNorm = dxPx / Math.max(1, panel.rw);
      const moveAll = drag.moveAll || e.shiftKey;
      uiState.activeDragLaneIdx = moveAll ? -1 : drag.laneIdx;
      $('canvasStage').style.cursor = 'ew-resize';
      if (moveAll) {
        const minOrig = Math.min(...drag.origXs);
        const maxOrig = Math.max(...drag.origXs);
        const clampedD = Math.max(0.01 - minOrig, Math.min(0.99 - maxOrig, dNorm));
        l.customX = drag.origXs.map(u => +(u + clampedD).toFixed(5));
      } else {
        l.customX = drag.origXs.slice();
        l.customX[drag.laneIdx] = +Math.max(0.01, Math.min(0.99, drag.origXs[drag.laneIdx] + dNorm)).toFixed(5);
      }
      requestDraw(); return;
    }
    if (drag.kind === 'laneLabel') {
      const l = appState.lanes;
      const dxPx = (pt.x - gelX) - drag.startGelX;
      const dyPx = (pt.y - gelY) - drag.startGelY;
      if (drag.altIndividual) {
        if (!l.labelOffsets) l.labelOffsets = {};
        l.labelOffsets[drag.laneIdx] = {
          dx: Math.round(drag.origPerDx + dxPx),
          dy: Math.round(drag.origPerDy + dyPx)
        };
      } else {
        const panel = drag.panel || p0;
        const dNorm = dxPx / Math.max(1, panel.rw);
        const moveAll = drag.moveAll || e.shiftKey;
        uiState.activeDragLaneIdx = moveAll ? -1 : drag.laneIdx;
        if (moveAll) {
          const minOrig = Math.min(...drag.origXs);
          const maxOrig = Math.max(...drag.origXs);
          const clampedD = Math.max(0.01 - minOrig, Math.min(0.99 - maxOrig, dNorm));
          l.customX = drag.origXs.map(u => +(u + clampedD).toFixed(5));
        } else {
          l.customX = drag.origXs.slice();
          l.customX[drag.laneIdx] = +Math.max(0.01, Math.min(0.99, drag.origXs[drag.laneIdx] + dNorm)).toFixed(5);
        }
      }
      requestDraw(); return;
    }
    if (drag.kind === 'matrixTitle') {
      const dxPx = (pt.x - gelX) - drag.startGelX;
      const dyPx = (pt.y - gelY) - drag.startGelY;
      appState.matrix.titleOffsetX = Math.max(-80, Math.min(80, Math.round(drag.origTitleOffsetX + dxPx)));
      appState.matrix.offsetY = Math.max(-80, Math.min(80, Math.round(drag.origOffsetY + dyPx)));
      $('slMxTitleX').value = appState.matrix.titleOffsetX;
      $('valMxTitleX').textContent = appState.matrix.titleOffsetX + 'px';
      $('slMxOffsetY').value = appState.matrix.offsetY;
      $('valMxOffsetY').textContent = appState.matrix.offsetY + 'px';
      requestDraw(); return;
    }
    if (drag.kind === 'bracket') {
      drag.bracket.offsetX = Math.round(drag.origOffX + ((pt.x - gelX) - drag.startGelX));
      drag.bracket.offsetY = Math.round(drag.origOffY + ((pt.y - gelY) - drag.startGelY));
      requestDraw(); return;
    }
    if (drag.kind === 'mcTitle') {
      appState.multichannel.titleOffsetY = Math.max(-50, Math.min(40, Math.round(drag.origOffY + ((pt.y - gelY) - drag.startGelY))));
      requestDraw(); return;
    }
    if (drag.kind === 'wbTitle') {
      const dxPx = (pt.x - gelX) - drag.startGelX;
      const dyPx = (pt.y - gelY) - drag.startGelY;
      if (Math.hypot(dxPx, dyPx) > 2) drag.dragged = true;
      appState.wbStack.titleOffsetX = Math.max(-160, Math.min(160, Math.round(drag.origOffX + dxPx)));
      appState.wbStack.titleOffsetY = Math.max(-80, Math.min(80, Math.round(drag.origOffY + dyPx)));
      if ($('slWbTitleOx')) { $('slWbTitleOx').value = appState.wbStack.titleOffsetX; $('valWbTitleOx').textContent = appState.wbStack.titleOffsetX + 'px'; }
      if ($('slWbTitleOy')) { $('slWbTitleOy').value = appState.wbStack.titleOffsetY; $('valWbTitleOy').textContent = appState.wbStack.titleOffsetY + 'px'; }
      requestDraw(); return;
    }
    if (drag.kind === 'markerUnit') {
      drag.marker.unitOffsetX = Math.round(drag.origOffX + ((pt.x - gelX) - drag.startGelX));
      drag.marker.unitOffsetY = Math.round(drag.origOffY + ((pt.y - gelY) - drag.startGelY));
      requestDraw(); return;
    }
    if (drag.kind === 'markerBand') {
      const mp = drag.panel || p0;
      const my = (pt.y - (gelY + mp.ry)) / mp.rh;
      drag.band.y = +Math.max(0.01, Math.min(0.99, my)).toFixed(4);
      uiState.activeDragGuideY = drag.band.y;
      if (e.shiftKey) {
        const sign = drag.marker.side === 'right' ? 1 : -1;
        drag.marker.offsetX = Math.max(-15, Math.min(60, Math.round(drag.origMkOffX + sign * ((pt.x - gelX) - drag.startGelX))));
      }
      requestDraw(); return;
    }
    if (drag.kind === 'laneHandle') {
      const l = appState.lanes;
      const dNorm = pnx - drag.startPNX;
      const moveAll = drag.moveAll || e.shiftKey;
      uiState.activeDragLaneIdx = moveAll ? -1 : drag.index;
      if (moveAll) {
        const minOrig = Math.min(...drag.origXs);
        const maxOrig = Math.max(...drag.origXs);
        const clampedD = Math.max(0.01 - minOrig, Math.min(0.99 - maxOrig, dNorm));
        l.customX = drag.origXs.map(u => +(u + clampedD).toFixed(5));
      } else {
        l.customX = drag.origXs.slice();
        l.customX[drag.index] = +Math.max(0.01, Math.min(0.99, drag.origXs[drag.index] + dNorm)).toFixed(5);
      }
      requestDraw(); return;
    }
    if (drag.kind === 'subBandHandle') {
      const r = drag.roi;
      const mb = r.manualBands && r.manualBands[drag.bandIdx];
      if (mb) {
        const relY = Math.max(0, Math.min(1, (pny - r.y) / Math.max(1e-4, r.h)));
        if (drag.edge === 'top') mb.y0 = +Math.min(mb.y1 - 0.03, relY).toFixed(4);
        else mb.y1 = +Math.max(mb.y0 + 0.03, relY).toFixed(4);
        GelAnalysis.recomputeAllRois(appState.analysis);
        renderAnalysisPanels();
        requestDraw();
      }
      return;
    }
    if (drag.kind === 'cropMove') {
      const oc = drag.origCrop;
      uiState.tempCrop.x = Math.max(0, Math.min(1 - oc.w, oc.x + (nx - drag.startNX)));
      uiState.tempCrop.y = Math.max(0, Math.min(1 - oc.h, oc.y + (ny - drag.startNY)));
      requestDraw(); return;
    }
    if (drag.kind === 'cropHandle') {
      const oc = drag.origCrop, c = uiState.tempCrop, minSz = 0.05;
      const dx = nx - drag.startNX, dy = ny - drag.startNY;
      let x0 = oc.x, y0 = oc.y, x1 = oc.x + oc.w, y1 = oc.y + oc.h;
      if (drag.handle.includes('w')) x0 = Math.max(0, Math.min(x1 - minSz, oc.x + dx));
      if (drag.handle.includes('e')) x1 = Math.min(1, Math.max(x0 + minSz, oc.x + oc.w + dx));
      if (drag.handle.includes('n')) y0 = Math.max(0, Math.min(y1 - minSz, oc.y + dy));
      if (drag.handle.includes('s')) y1 = Math.min(1, Math.max(y0 + minSz, oc.y + oc.h + dy));

      // Aspect-Ratio Locked Crop (when WB Stack uniform crop lock is active)
      if (uiState.lockedCropRatio && gelW > 0 && gelH > 0) {
        const normR = uiState.lockedCropRatio * (gelH / gelW);
        const hdl = drag.handle;
        let nw = x1 - x0, nh = y1 - y0;
        if (hdl === 'n' || hdl === 's') {
          nh = Math.max(minSz, nh);
          nw = nh * normR;
          if (nw > 1) { nw = 1; nh = nw / normR; }
          const cx = oc.x + oc.w / 2;
          x0 = Math.max(0, Math.min(1 - nw, cx - nw / 2));
          x1 = x0 + nw;
          if (hdl === 'n') y0 = Math.max(0, y1 - nh);
          else y1 = Math.min(1, y0 + nh);
        } else {
          nw = Math.max(minSz, nw);
          nh = nw / normR;
          if (hdl === 'w' || hdl === 'e') {
            if (nh > 1) { nh = 1; nw = Math.min(1, nh * normR); }
            const cy = oc.y + oc.h / 2;
            y0 = Math.max(0, Math.min(1 - nh, cy - nh / 2));
            y1 = y0 + nh;
            if (hdl === 'w') x0 = Math.max(0, x1 - nw);
            else x1 = Math.min(1, x0 + nw);
          } else {
            // Corner handle: anchor opposite corner strictly inside [0, 1]
            const maxH = hdl.includes('n') ? y1 : (1 - y0);
            if (nh > maxH) { nh = maxH; nw = nh * normR; }
            const maxW = hdl.includes('w') ? x1 : (1 - x0);
            if (nw > maxW) { nw = maxW; nh = nw / normR; }
            if (hdl.includes('w')) x0 = x1 - nw; else x1 = x0 + nw;
            if (hdl.includes('n')) y0 = y1 - nh; else y1 = y0 + nh;
          }
        }
      }
      c.x = Math.max(0, x0); c.y = Math.max(0, y0);
      c.w = Math.max(minSz, Math.min(1 - c.x, x1 - x0));
      c.h = Math.max(minSz, Math.min(1 - c.y, y1 - y0));
      requestDraw(); return;
    }
    if (drag.kind === 'annoMove') {
      const dx = nx - drag.startNX, dy = ny - drag.startNY;
      drag.anno.x = drag.origX + dx; drag.anno.y = drag.origY + dy;
      if (drag.anno.x2 !== undefined) drag.anno.x2 = drag.origX2 + dx;
      if (drag.anno.y2 !== undefined) drag.anno.y2 = drag.origY2 + dy;
      requestDraw(); return;
    }
    if (drag.kind === 'annoEnd1') { drag.anno.x = nx; drag.anno.y = ny; requestDraw(); return; }
    if (drag.kind === 'annoEnd2') { drag.anno.x2 = nx; drag.anno.y2 = ny; requestDraw(); return; }
    if (drag.kind === 'roiDraw') {
      const x0 = Math.max(0, Math.min(1, Math.min(drag.startNX, pnx)));
      const y0 = Math.max(0, Math.min(1, Math.min(drag.startNY, pny)));
      const x1 = Math.max(0, Math.min(1, Math.max(drag.startNX, pnx)));
      const y1 = Math.max(0, Math.min(1, Math.max(drag.startNY, pny)));
      drag.roi.x = x0; drag.roi.y = y0;
      drag.roi.w = Math.max(0.012, x1 - x0); drag.roi.h = Math.max(0.012, y1 - y0);
      requestDraw(); return;
    }
    if (drag.kind === 'roiMove') {
      drag.roi.x = Math.max(0, Math.min(1 - drag.roi.w, drag.origX + (pnx - drag.startNX)));
      drag.roi.y = Math.max(0, Math.min(1 - drag.roi.h, drag.origY + (pny - drag.startNY)));
      requestDraw(); return;
    }
    if (drag.kind === 'roiHandle') {
      const or = drag.origRoi, r = drag.roi, minSz = 0.012;
      const dx = pnx - drag.startNX, dy = pny - drag.startNY;
      let x0 = or.x, y0 = or.y, x1 = or.x + or.w, y1 = or.y + or.h;
      if (drag.handle.includes('w')) x0 = Math.max(0, Math.min(x1 - minSz, or.x + dx));
      if (drag.handle.includes('e')) x1 = Math.min(1, Math.max(x0 + minSz, or.x + or.w + dx));
      if (drag.handle.includes('n')) y0 = Math.max(0, Math.min(y1 - minSz, or.y + dy));
      if (drag.handle.includes('s')) y1 = Math.min(1, Math.max(y0 + minSz, or.y + or.h + dy));
      r.x = x0; r.y = y0; r.w = x1 - x0; r.h = y1 - y0;
      requestDraw(); return;
    }
  });

  mainCanvas.addEventListener('pointerup', () => {
    if (!drag) return;
    const ended = drag;
    drag = null;
    uiState.activeDragGuideY = null;
    uiState.activeDragLaneIdx = null;
    $('canvasStage').style.cursor = 'default';
    if (ended.kind === 'matrixCellOrLane') {
      if (ended.dragged) {
        syncAnnotateUI();
        HistoryManager.push(appState, t('histLanePos'));
      } else {
        const row = appState.matrix.rows[ended.rowIdx];
        if (row) {
          if (!Array.isArray(row.values)) row.values = [];
          if ((row.type || 'symbol') === 'text' || ended.shiftKey) {
            editMatrixCellOnCanvas(ended.rowIdx, ended.laneIdx);
          } else {
            row.values[ended.laneIdx] = cycleMatrixCell(row.values[ended.laneIdx]);
            HistoryManager.push(appState, t('matrixSection'));
            renderMatrixList();
          }
        }
      }
    } else if (ended.kind === 'wbTitle') {
      if (ended.dragged) {
        syncWbStackUI();
        HistoryManager.push(appState, t('histWbTitlePos'));
      }
    } else if (ended.kind === 'markerBand' || ended.kind === 'markerUnit') {
      renderMarkerEditor(); renderAnalysisPanels();
      HistoryManager.push(appState, ended.kind === 'markerBand' ? `${t('histMarker')}: ${ended.band?.label || ''}` : t('histMarkerUnit'));
    } else if (['laneHandle', 'laneLabel', 'matrixTitle', 'bracket', 'mcTitle', 'annoMove', 'annoEnd1', 'annoEnd2'].includes(ended.kind)) {
      if (ended.kind === 'laneLabel' || ended.kind === 'matrixTitle') syncAnnotateUI();
      const histLabelMap = {
        laneHandle: t('histLanePos'),
        laneLabel: t('histLanePos'),
        matrixTitle: t('histMatrixPos'),
        bracket: t('histBracketPos'),
        mcTitle: t('histMcTitle'),
        annoMove: t('histAnnoMove'),
        annoEnd1: t('histAnnoMove'),
        annoEnd2: ended.isNew ? t('histAnnoAdd') : t('histAnnoMove')
      };
      HistoryManager.push(appState, histLabelMap[ended.kind] || t('histEdit'));
      if (ended.isNew) setTool('select');
    } else if (ended.kind === 'roiDraw' || ended.kind === 'roiMove' || ended.kind === 'roiHandle' || ended.kind === 'subBandHandle') {
      if (ended.kind === 'roiDraw' && !ended.roi.isBg) {
        ended.roi.label = getAutoBandLabel(ended.roi.groupId, ended.roi.x + ended.roi.w / 2);
      }
      GelAnalysis.recomputeAllRois(appState.analysis);
      renderAnalysisPanels();
      const rLbl = ended.kind === 'roiDraw'
        ? (ended.roi.isBg ? t('histBgRoiAdd') : `${t('histRoiAdd')}: ${ended.roi.label}`)
        : (ended.kind === 'subBandHandle' ? t('histDensEdit') : (ended.kind === 'roiHandle' ? t('histRoiResize') : t('histRoiMove')));
      HistoryManager.push(appState, rLbl);
    }
    requestDraw();
  });

  mainCanvas.addEventListener('dblclick', (e) => {
    if (!currentLayout) return;
    const pt = screenToFigure(e.clientX, e.clientY);
    const hit = hitTestCanvas(pt.x, pt.y);
    if (!hit) return;
    if (hit.anno && (hit.anno.type === 'text' || hit.anno.type === 'pointer')) {
      const fx = hit.anno.type === 'pointer'
        ? currentLayout.gelX + (hit.anno.x2 ?? hit.anno.x) * currentLayout.gelW
        : currentLayout.gelX + hit.anno.x * currentLayout.gelW;
      const fy = hit.anno.type === 'pointer'
        ? currentLayout.gelY + (hit.anno.y2 ?? hit.anno.y) * currentLayout.gelH
        : currentLayout.gelY + hit.anno.y * currentLayout.gelH;
      openCanvasInlineEditor({
        figX: fx, figY: fy, width: 120, value: hit.anno.text || '',
        onCommit: (val) => { hit.anno.text = val; HistoryManager.push(appState, t('histEdit')); renderAnnoInspector(); requestDraw(); }
      });
    } else if (hit.kind === 'laneLabel') {
      editLaneLabelOnCanvas(hit.laneIdx);
    } else if (hit.kind === 'matrixCell') {
      editMatrixCellOnCanvas(hit.rowIdx, hit.laneIdx);
    } else if (hit.kind === 'matrixTitle') {
      const row = appState.matrix.rows[hit.rowIdx];
      if (!row) return;
      const box = hit.box;
      openCanvasInlineEditor({
        figX: box ? (box.x + box.w / 2) : pt.x, figY: box ? (box.y + box.h / 2) : pt.y,
        width: Math.max(96, box ? box.w + 18 : 100), value: row.title || '',
        onCommit: (val) => { row.title = val.trim(); HistoryManager.push(appState, t('matrixSection')); renderMatrixList(); requestDraw(); }
      });
    } else if (hit.kind === 'bracket') {
      const box = hit.box;
      openCanvasInlineEditor({
        figX: box ? (box.x + box.w / 2) : pt.x, figY: box ? (box.y + box.h / 2) : pt.y,
        width: 110, value: hit.bracket.label || '',
        onCommit: (val) => { hit.bracket.label = val.trim(); HistoryManager.push(appState, t('bracketsSection')); renderBracketList(); requestDraw(); }
      });
    } else if (hit.kind === 'markerBand') {
      const box = hit.box;
      openCanvasInlineEditor({
        figX: box ? (box.x + box.w / 2) : pt.x, figY: box ? (box.y + box.h / 2) : pt.y,
        width: 80, value: hit.band.label || String(hit.band.value),
        onCommit: (val) => {
          if (!val.trim()) return;
          hit.band.label = val.trim();
          const num = parseFloat(val);
          if (Number.isFinite(num)) hit.band.value = num;
          HistoryManager.push(appState, `${t('histMarker')}: ${hit.band.label}`); renderMarkerEditor(); renderAnalysisPanels(); requestDraw();
        }
      });
    } else if (hit.kind === 'markerUnit') {
      const box = hit.box;
      openCanvasInlineEditor({
        figX: box ? (box.x + box.w / 2) : pt.x, figY: box ? (box.y + box.h / 2) : pt.y,
        width: 76, value: hit.marker.unit || '',
        onCommit: (val) => { hit.marker.unit = val.trim(); HistoryManager.push(appState, t('histMarkerUnit')); renderMarkerEditor(); renderAnalysisPanels(); requestDraw(); }
      });
    } else if (hit.kind === 'mcTitle' && !hit.isMerge) {
      const ch = appState.multichannel.channels.find(c => c.id === hit.chId);
      if (!ch) return;
      const box = hit.box;
      openCanvasInlineEditor({
        figX: box ? (box.x + box.w / 2) : pt.x, figY: box ? (box.y + box.h / 2) : pt.y,
        width: 110, value: ch.name || '',
        onCommit: (val) => { if (!val.trim()) return; ch.name = val.trim(); HistoryManager.push(appState, t('histMcTitle')); syncChannelsUI(); reprocessAndDraw(false); }
      });
    } else if (hit.kind === 'wbTitle') {
      const p = appState.wbStack.panels.find(x => x.id === hit.panelId);
      if (!p) return;
      const box = hit.box;
      openCanvasInlineEditor({
        figX: box ? (box.x + box.w / 2) : pt.x, figY: box ? (box.y + box.h / 2) : pt.y,
        width: Math.max(110, box ? box.w + 20 : 120), value: p.title || '',
        onCommit: (val) => { p.title = val.trim(); HistoryManager.push(appState, t('wbStackTab')); syncWbStackUI(); requestDraw(); }
      });
    } else if (hit.kind === 'roiMove') {
      const next = prompt(t('densRenamePrompt'), hit.roi.label || '');
      if (next !== null && next.trim()) { hit.roi.label = next.trim(); HistoryManager.push(appState, t('histDensEdit')); renderAnalysisPanels(); requestDraw(); }
    }
  });

  $('canvasStage').addEventListener('wheel', (e) => {
    if (!ImagePipeline.getSource()) return;
    e.preventDefault();
    const rect = mainCanvas.getBoundingClientRect();
    const sx = e.clientX - rect.left, sy = e.clientY - rect.top;
    const nextZoom = Math.max(0.08, Math.min(8, uiState.zoom * (e.deltaY < 0 ? 1.12 : 1 / 1.12)));
    const ratio = nextZoom / uiState.zoom;
    uiState.panX = sx - (sx - uiState.panX) * ratio;
    uiState.panY = sy - (sy - uiState.panY) * ratio;
    uiState.zoom = nextZoom;
    updateZoomDisplay(); requestDraw();
  }, { passive: false });

  // --- Wire Up UI Events ---
  function bindEvents() {
    $('btnOpenFile').addEventListener('click', () => $('fileInput').click());
    $('btnEmptyOpen').addEventListener('click', () => $('fileInput').click());
    $('fileInput').addEventListener('change', (e) => { if (e.target.files[0]) loadFile(e.target.files[0]); e.target.value = ''; });
    $('btnLoadProjMenu').addEventListener('click', () => { $('demoDropdown').classList.remove('open'); $('projInput').click(); });
    $('projInput').addEventListener('change', (e) => { if (e.target.files[0]) loadFile(e.target.files[0]); e.target.value = ''; });
    $('btnSaveProjMenu').addEventListener('click', () => {
      $('demoDropdown').classList.remove('open');
      if (!ImagePipeline.getSource()) return;
      GelExporter.saveProject(appState); toast(t('savedProjToast'));
    });

    $('btnDemoMenu').addEventListener('click', (e) => { e.stopPropagation(); $('demoDropdown').classList.toggle('open'); });
    document.addEventListener('click', () => $('demoDropdown').classList.remove('open'));
    document.querySelectorAll('[data-demo]').forEach(el => el.addEventListener('click', () => {
      $('demoDropdown').classList.remove('open'); loadDemo(el.dataset.demo);
    }));

    // Paste
    async function tryPasteFromClipboard() {
      try {
        const items = await navigator.clipboard.read();
        for (const item of items) {
          const imgType = item.types.find(tp => tp.startsWith('image/'));
          if (imgType) {
            const blob = await item.getType(imgType);
            loadFile(new File([blob], 'pasted_gel.png', { type: imgType }));
            return;
          }
        }
        toast(t('pasteNoImg'));
      } catch { toast(t('pasteDirectHint')); }
    }
    $('btnEmptyPaste').addEventListener('click', tryPasteFromClipboard);
    window.addEventListener('paste', (e) => {
      if (['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName)) return;
      for (const it of (e.clipboardData?.items || [])) {
        if (it.type.startsWith('image/')) { const f = it.getAsFile(); if (f) { loadFile(f); e.preventDefault(); return; } }
      }
    });

    // Drag & Drop
    let dragCounter = 0;
    window.addEventListener('dragenter', (e) => { e.preventDefault(); dragCounter++; $('dropOverlay').classList.add('visible'); });
    window.addEventListener('dragover', (e) => e.preventDefault());
    window.addEventListener('dragleave', () => { dragCounter = Math.max(0, dragCounter - 1); if (dragCounter === 0) $('dropOverlay').classList.remove('visible'); });
    window.addEventListener('drop', (e) => {
      e.preventDefault(); dragCounter = 0; $('dropOverlay').classList.remove('visible');
      const files = e.dataTransfer?.files;
      if (!files || !files.length) return;
      // Dropping multiple image files at once automatically launches Multi-Channel Fluorescence Merge!
      if (files.length >= 2 && Array.from(files).every(f => !f.name.endsWith('.json'))) {
        addChannelFiles(files);
        switchTab('channels');
      } else {
        loadFile(files[0]);
      }
    });

    // Undo / Redo / Reset All / Back to Home / Zoom / Compare
    $('btnUndo').addEventListener('click', () => { const prev = HistoryManager.undo(); if (prev) { appState = prev; syncAllUI(); reprocessAndDraw(true); } });
    $('btnRedo').addEventListener('click', () => { const next = HistoryManager.redo(); if (next) { appState = next; syncAllUI(); reprocessAndDraw(true); } });
    $('btnConfirmCancel').addEventListener('click', closeConfirmModal);
    $('btnCloseConfirm').addEventListener('click', closeConfirmModal);
    $('confirmModal').addEventListener('click', (e) => { if (e.target === $('confirmModal')) closeConfirmModal(); });
    $('btnConfirmOk').addEventListener('click', () => {
      const fn = pendingConfirmAction;
      closeConfirmModal();
      if (typeof fn === 'function') fn();
    });

    $('btnResetAll').addEventListener('click', () => {
      if (!ImagePipeline.getSource()) return;
      showConfirmModal({
        title: t('confirmResetTitle'),
        message: t('confirmResetMsg'),
        confirmText: t('confirmResetOk'),
        danger: true,
        onConfirm: () => {
          appState = initialLoadedState ? JSON.parse(JSON.stringify(initialLoadedState)) : createDefaultState();
          uiState.selectedAnnoId = null;
          uiState.selectedRoiId = null;
          uiState.selectedBandId = null;
          uiState.activeMarkerId = getActiveEditTarget(appState).markers[0]?.id || null;
          uiState.compareRaw = false;
          $('btnCompare').classList.remove('active');
          setTool('select');
          syncAllUI();
          reprocessAndDraw(true);
          HistoryManager.push(appState, t('histResetAll'));
          fitView();
          toast(t('resetAllDoneToast'));
        }
      });
    });

    const promptBackHome = () => {
      if (!ImagePipeline.getSource()) return;
      showConfirmModal({
        title: t('confirmHomeTitle'),
        message: t('confirmHomeMsg'),
        confirmText: t('confirmHomeOk'),
        danger: true,
        onConfirm: () => {
          ImagePipeline.clearSource();
          ImagePipeline.clearWbSources();
          ImagePipeline.clearMarkerRefSources();
          appState = createDefaultState();
          initialLoadedState = null;
          lastGelOrigin = null;
          uiState.selectedAnnoId = null;
          uiState.selectedRoiId = null;
          uiState.selectedBandId = null;
          uiState.activeMarkerId = null;
          uiState.compareRaw = false;
          uiState.densDrawBgMode = false;
          $('btnCompare').classList.remove('active');
          $('historyPanel').classList.remove('open');
          $('btnHistory').classList.remove('active');
          $('emptyState').classList.remove('hidden');
          $('stImageInfo').textContent = '—';
          $('stCanvasDim').textContent = '—';
          $('lblCanvasDim').textContent = '—';
          $('stCursorPos').textContent = 'X: — Y: —';
          $('stPixelVal').textContent = 'I: —';
          $('stEstSize').textContent = '';
          HistoryManager.clear();
          setTool('select');
          syncAllUI();
          updateDocActionButtons();
          drawMain();
          toast(t('backHomeDoneToast'));
        }
      });
    };
    $('btnBackHome').addEventListener('click', promptBackHome);
    $('brandHomeTrigger').addEventListener('click', promptBackHome);

    $('btnZoomIn').addEventListener('click', () => { uiState.zoom = Math.min(8, uiState.zoom * 1.2); updateZoomDisplay(); requestDraw(); });
    $('btnZoomOut').addEventListener('click', () => { uiState.zoom = Math.max(0.08, uiState.zoom / 1.2); updateZoomDisplay(); requestDraw(); });
    $('btnZoomFit').addEventListener('click', fitView);
    $('btnCompare').addEventListener('click', () => { uiState.compareRaw = !uiState.compareRaw; $('btnCompare').classList.toggle('active', uiState.compareRaw); requestDraw(); });

    // Quick Copy PNG & Copy Vector to AI!
    $('btnCopyQuick').addEventListener('click', async () => {
      if (!ImagePipeline.getSource()) return;
      try { await GelExporter.copyPngToClipboard(appState, 2); toast(t('copiedImgToast')); }
      catch (err) { toast('Copy failed: ' + err.message, 3000); }
    });
    const doCopyAi = async () => {
      if (!ImagePipeline.getSource()) return;
      try { await GelExporter.copyVectorToAI(appState); toast(t('copiedAiToast'), 3400); }
      catch (err) { toast('Copy SVG failed: ' + err.message, 3200); }
    };
    $('btnCopyAiQuick').addEventListener('click', doCopyAi);
    $('btnModalCopyAi').addEventListener('click', doCopyAi);

    // Export Modal
    $('btnOpenExport').addEventListener('click', () => {
      if (!ImagePipeline.getSource()) return;
      $('txtProcessLog').value = GelExporter.buildProcessingLog(appState);
      $('exportModal').classList.add('open');
    });
    $('btnCloseExport').addEventListener('click', () => $('exportModal').classList.remove('open'));
    $('exportModal').addEventListener('click', (e) => { if (e.target === $('exportModal')) $('exportModal').classList.remove('open'); });

    document.querySelectorAll('#expFormatGrid .fmt-card').forEach(card => {
      card.addEventListener('click', () => {
        uiState.exportFormat = card.dataset.fmt;
        document.querySelectorAll('#expFormatGrid .fmt-card').forEach(c => c.classList.toggle('active', c === card));
        const isVec = uiState.exportFormat === 'svg' || uiState.exportFormat === 'pdf';
        $('expScaleRow').style.display = isVec ? 'none' : 'flex';
        $('expQualityRow').style.display = (uiState.exportFormat === 'jpeg' || uiState.exportFormat === 'webp') ? 'flex' : 'none';
      });
    });
    $('expQuality').addEventListener('input', (e) => { $('valExpQuality').textContent = e.target.value + '%'; });

    $('btnModalDownload').addEventListener('click', async () => {
      const fmt = uiState.exportFormat;
      if (fmt === 'svg') {
        GelExporter.exportSVG(appState);
      } else if (fmt === 'pdf') {
        await GelExporter.exportPDF(appState);
        toast(t('pdfSuccess'), 3200);
      } else {
        GelExporter.exportBitmap(appState, fmt, parseInt($('expScale').value) || 2, (parseInt($('expQuality').value) || 95) / 100);
      }
      $('exportModal').classList.remove('open');
    });
    $('btnModalCopyImg').addEventListener('click', async () => {
      try { await GelExporter.copyPngToClipboard(appState, parseInt($('expScale').value) || 2); toast(t('copiedImgToast')); }
      catch (err) { toast('Copy failed: ' + err.message); }
    });
    $('btnExportProject').addEventListener('click', () => { GelExporter.saveProject(appState); toast(t('savedProjToast')); });
    $('btnCopyLog').addEventListener('click', async () => { await copyTextSafe($('txtProcessLog').value); toast(t('copiedLogToast')); });

    // Language & Theme
    $('btnLang').addEventListener('click', () => {
      currentLang = currentLang === 'zh' ? 'en' : 'zh';
      applyI18n(); syncAllUI(); updateIntegrityBadge();
      renderHistoryPanel(HistoryManager.getEntries());
      if (typeof AutoUpdater !== 'undefined') renderUpdateBadge(AutoUpdater.getLastResult());
    });
    $('btnTheme').addEventListener('click', () => {
      uiState.theme = uiState.theme === 'dark' ? 'light' : 'dark';
      document.documentElement.setAttribute('data-theme', uiState.theme);
      drawHistogram();
    });

    // Photoshop-style History Panel
    function renderHistoryPanel(snap) {
      const list = $('historyList');
      if (!list || !snap) return;
      const entries = snap.entries || [];
      $('histCountMeta').textContent = entries.length ? `${snap.currentIndex + 1} / ${entries.length}` : '0';
      $('btnHistUndo').disabled = snap.currentIndex <= 0;
      $('btnHistRedo').disabled = snap.currentIndex >= entries.length - 1;
      $('btnHistReset').disabled = snap.currentIndex <= 0;

      if (!entries.length) {
        list.innerHTML = `<div class="hist-empty">${t('histEmpty')}</div>`;
        return;
      }
      list.innerHTML = '';
      entries.forEach((item) => {
        const row = document.createElement('button');
        const isCur = item.index === snap.currentIndex;
        const isFuture = item.index > snap.currentIndex;
        row.className = 'hist-item' + (isCur ? ' active' : '') + (isFuture ? ' future' : '');
        row.innerHTML = `
          <span class="hist-idx">${item.index + 1}</span>
          <span class="hist-label">${escapeAttr(item.label)}</span>
          <span class="hist-time">${escapeAttr(item.time)}</span>
        `;
        row.addEventListener('click', () => {
          const restored = HistoryManager.jumpTo(item.index);
          if (restored) {
            appState = restored;
            uiState.selectedAnnoId = null;
            uiState.selectedRoiId = null;
            syncAllUI();
            reprocessAndDraw(true);
            fitView();
          }
        });
        list.appendChild(row);
      });
      const activeEl = list.querySelector('.hist-item.active');
      if (activeEl && activeEl.scrollIntoView) activeEl.scrollIntoView({ block: 'nearest' });
    }

    HistoryManager.onChange(renderHistoryPanel);
    const toggleHistoryPanel = (force) => {
      const panel = $('historyPanel');
      const next = (force !== undefined) ? !!force : !panel.classList.contains('open');
      panel.classList.toggle('open', next);
      $('btnHistory').classList.toggle('active', next);
      if (next) renderHistoryPanel(HistoryManager.getEntries());
    };
    $('btnHistory').addEventListener('click', () => toggleHistoryPanel());
    $('btnCloseHistory').addEventListener('click', () => toggleHistoryPanel(false));
    $('btnHistUndo').addEventListener('click', () => $('btnUndo').click());
    $('btnHistRedo').addEventListener('click', () => $('btnRedo').click());
    $('btnHistReset').addEventListener('click', () => {
      const restored = HistoryManager.jumpTo(0);
      if (restored) {
        appState = restored;
        uiState.selectedAnnoId = null;
        uiState.selectedRoiId = null;
        syncAllUI(); reprocessAndDraw(true); fitView();
      }
    });

    // Silent GitHub Static Auto-Updater (ChenSTeam/Some_tools/versions.json)
    function renderUpdateBadge(res) {
      const badge = $('appVersionBadge');
      if (!badge) return;
      const ver = typeof GELTOOL_VERSION !== 'undefined' ? GELTOOL_VERSION : 'v1.0.0';
      if (res && res.status === 'update' && !res.skipped) {
        badge.classList.add('has-update');
        badge.textContent = `${ver} · ↑ ${res.remoteVer}`;
        badge.title = `${t('updNewAvailable')}: ${res.remoteVer}`;
      } else {
        badge.classList.remove('has-update');
        badge.textContent = ver;
        badge.title = t('updCheckTitle');
      }
    }

    function renderUpdateModal(res, isChecking = false) {
      const ver = typeof GELTOOL_VERSION !== 'undefined' ? GELTOOL_VERSION : 'v1.0.0';
      $('updCurVer').textContent = ver;
      const statusEl = $('updStatusBadge');
      const remoteEl = $('updRemoteVer');
      const notesEl = $('updNotesBox');
      const metaEl = $('updReleaseMeta');
      const dlBtn = $('btnUpdDownload');
      const skipBtn = $('btnUpdSkip');

      if (isChecking) {
        remoteEl.textContent = '...';
        statusEl.className = 'upd-status checking';
        statusEl.textContent = t('updChecking');
        notesEl.textContent = '';
        notesEl.style.display = 'none';
        metaEl.textContent = '';
        dlBtn.style.display = 'none';
        skipBtn.style.display = 'none';
        return;
      }

      if (!res || res.status === 'offline' || res.status === 'not_found') {
        const is404 = res && res.status === 'not_found';
        remoteEl.textContent = '—';
        statusEl.className = 'upd-status offline';
        statusEl.textContent = is404 ? t('updNotFound') : t('updOffline');
        notesEl.textContent = is404 ? t('updNotFoundDesc') : t('updOfflineDesc');
        notesEl.style.display = 'block';
        metaEl.textContent = 'github.com/ChenSTeam/Some_tools';
        dlBtn.style.display = 'none';
        skipBtn.style.display = 'none';
        return;
      }

      remoteEl.textContent = res.remoteVer || ver;
      const noteText = (res.notes && (res.notes[currentLang] || res.notes.zh || res.notes.en)) || '';
      notesEl.textContent = noteText;
      notesEl.style.display = noteText ? 'block' : 'none';
      metaEl.textContent = res.releasedAt ? `${t('updReleasedAt')}: ${res.releasedAt}` : '';

      if (res.status === 'update') {
        statusEl.className = 'upd-status available';
        statusEl.textContent = `${t('updNewAvailable')} (${res.remoteVer})`;
        dlBtn.style.display = 'inline-flex';
        skipBtn.style.display = 'inline-flex';
      } else {
        statusEl.className = 'upd-status latest';
        statusEl.textContent = t('updUpToDate');
        dlBtn.style.display = 'none';
        skipBtn.style.display = 'none';
      }
    }

    async function runUpdateCheck(opts = {}) {
      if (typeof AutoUpdater === 'undefined') return;
      if (opts.showModal) {
        $('updateModal').classList.add('open');
        renderUpdateModal(null, true);
      }
      const res = await AutoUpdater.check({ silent: !!opts.silent, force: !!opts.force });
      renderUpdateBadge(res);
      if (opts.showModal || $('updateModal').classList.contains('open')) {
        renderUpdateModal(res, false);
      }
    }

    $('appVersionBadge').addEventListener('click', () => runUpdateCheck({ force: true, showModal: true }));
    $('btnCloseUpdate').addEventListener('click', () => $('updateModal').classList.remove('open'));
    $('updateModal').addEventListener('click', (e) => { if (e.target === $('updateModal')) $('updateModal').classList.remove('open'); });
    $('btnUpdCheckNow').addEventListener('click', () => runUpdateCheck({ force: true, showModal: true }));
    $('btnUpdOpenRepo').addEventListener('click', () => {
      const info = typeof AutoUpdater !== 'undefined' ? AutoUpdater.getLastResult() : null;
      window.open(info?.repoUrl || 'https://github.com/ChenSTeam/Some_tools', '_blank', 'noopener');
    });
    $('btnUpdDownload').addEventListener('click', async () => {
      const info = typeof AutoUpdater !== 'undefined' ? AutoUpdater.getLastResult() : null;
      if (!info) return;
      toast(t('updDownloading'), 2400);
      const ok = await AutoUpdater.downloadLatest(info);
      if (ok) toast(t('updDownloadDone'), 3200);
    });
    $('btnUpdSkip').addEventListener('click', () => {
      const info = typeof AutoUpdater !== 'undefined' ? AutoUpdater.getLastResult() : null;
      if (info && info.remoteVer) {
        AutoUpdater.setSkippedVersion(info.remoteVer);
        info.skipped = true;
        renderUpdateBadge(info);
        $('updateModal').classList.remove('open');
        toast(t('updSkippedToast'));
      }
    });

    // Tools & Tabs
    document.querySelectorAll('#toolRail .tool-btn').forEach(btn => btn.addEventListener('click', () => setTool(btn.dataset.tool)));
    document.querySelectorAll('.inspector-tabs .tab-btn').forEach(btn => btn.addEventListener('click', () => switchTab(btn.dataset.tab)));
    $('btnBannerApply').addEventListener('click', () => {
      if (uiState.tool === 'crop' && uiState.tempCrop) {
        const tgt = getActiveEditTarget(appState);
        const oldCrop = { ...tgt.adjust.crop };
        const newCrop = { ...uiState.tempCrop };
        remapCoordinatesForCrop(appState, oldCrop, newCrop, tgt.panel);
        tgt.adjust.crop = newCrop;
        uiState.tempCrop = null;
        HistoryManager.push(appState, t('histCrop'));
        setTool('select');
        syncAllUI();
        reprocessAndDraw(true);
        fitView();
      }
    });
    $('btnBannerCancel').addEventListener('click', () => { setTool('select'); fitView(); });

    // --- ADJUST CONTROLS (routes automatically to active WB panel in WB Stack mode!) ---
    document.querySelectorAll('#presetGrid .preset-chip').forEach(btn => btn.addEventListener('click', () => applyPresetToState(btn.dataset.preset, true)));

    const sliderHistNames = {
      black: 'histLevels', white: 'histLevels', gamma: 'histGamma',
      brightness: 'histBrightContrast', contrast: 'histBrightContrast',
      bgStrength: 'histBgFlatten', bgRadius: 'histBgFlatten', rotateDeg: 'histRotate'
    };
    const bindSlider = (id, key, isFloat = false) => {
      const el = $(id);
      el.addEventListener('input', () => {
        const adj = getActiveEditTarget(appState).adjust;
        adj[key] = isFloat ? parseFloat(el.value) : parseInt(el.value);
        if (key === 'black' && adj.black >= adj.white) adj.white = Math.min(100, adj.black + 1);
        if (key === 'white' && adj.white <= adj.black) adj.black = Math.max(0, adj.white - 1);
        syncAdjustUI(); reprocessAndDraw(false);
      });
      el.addEventListener('change', () => {
        GelAnalysis.recomputeAllRois(appState.analysis);
        renderAnalysisPanels();
        HistoryManager.push(appState, t(sliderHistNames[key] || 'histEdit'));
      });
    };
    bindSlider('slBlack', 'black', true); bindSlider('slWhite', 'white', true);
    bindSlider('slGamma', 'gamma', true); bindSlider('slBrightness', 'brightness', false);
    bindSlider('slContrast', 'contrast', false); bindSlider('slBgStrength', 'bgStrength', false);
    bindSlider('slBgRadius', 'bgRadius', false); bindSlider('slRotate', 'rotateDeg', true);

    $('btnAutoLevels').addEventListener('click', () => {
      if (!ImagePipeline.getSource()) return;
      const auto = ImagePipeline.computeAutoLevels();
      const adj = getActiveEditTarget(appState).adjust;
      adj.black = auto.black; adj.white = auto.white;
      syncAdjustUI(); reprocessAndDraw(true); HistoryManager.push(appState, t('autoLevels'));
    });
    $('btnResetAdjust').addEventListener('click', () => {
      const adj = getActiveEditTarget(appState).adjust;
      Object.assign(adj, { black: 0, white: 100, gamma: 1.0, brightness: 0, contrast: 0, invert: false, bgFlatten: false, lut: 'none', channel: 'orig', rotateDeg: 0 });
      syncAdjustUI(); reprocessAndDraw(true); HistoryManager.push(appState, t('histResetAdjust'));
    });
    $('chkInvert').addEventListener('change', (e) => { getActiveEditTarget(appState).adjust.invert = e.target.checked; reprocessAndDraw(true); HistoryManager.push(appState, t('invert')); });
    $('selChannel').addEventListener('change', (e) => { getActiveEditTarget(appState).adjust.channel = e.target.value; reprocessAndDraw(true); HistoryManager.push(appState, t('channel')); });
    $('selLut').addEventListener('change', (e) => { getActiveEditTarget(appState).adjust.lut = e.target.value; reprocessAndDraw(true); HistoryManager.push(appState, t('lut')); });
    $('chkBgFlatten').addEventListener('change', (e) => { getActiveEditTarget(appState).adjust.bgFlatten = e.target.checked; reprocessAndDraw(true); HistoryManager.push(appState, t('histBgFlatten')); });
    $('chkGrid').addEventListener('change', (e) => { uiState.showGrid = e.target.checked; requestDraw(); });

    $('btnRotCCW').addEventListener('click', () => { const a = getActiveEditTarget(appState).adjust; a.rotate90 = (a.rotate90 - 90 + 360) % 360; reprocessAndDraw(true); HistoryManager.push(appState, t('histRotate')); fitView(); });
    $('btnRotCW').addEventListener('click', () => { const a = getActiveEditTarget(appState).adjust; a.rotate90 = (a.rotate90 + 90) % 360; reprocessAndDraw(true); HistoryManager.push(appState, t('histRotate')); fitView(); });
    $('btnFlipH').addEventListener('click', () => { const a = getActiveEditTarget(appState).adjust; a.flipH = !a.flipH; reprocessAndDraw(true); HistoryManager.push(appState, t('histFlip')); });
    $('btnFlipV').addEventListener('click', () => { const a = getActiveEditTarget(appState).adjust; a.flipV = !a.flipV; reprocessAndDraw(true); HistoryManager.push(appState, t('histFlip')); });
    $('btnEnterCrop').addEventListener('click', () => setTool('crop'));
    $('btnResetCrop').addEventListener('click', () => {
      const tgt = getActiveEditTarget(appState);
      const oldCrop = { ...tgt.adjust.crop };
      const fullCrop = { x: 0, y: 0, w: 1, h: 1 };
      remapCoordinatesForCrop(appState, oldCrop, fullCrop, tgt.panel);
      tgt.adjust.crop = fullCrop;
      syncAllUI();
      reprocessAndDraw(true);
      HistoryManager.push(appState, t('histResetCrop'));
      fitView();
    });

    // --- CANVAS AUTO-FIT & MANUAL SIZE CONTROLS ---
    document.querySelectorAll('#canvasModeSeg .seg-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const isAuto = btn.dataset.cmode === 'auto';
        if (!isAuto && appState.layout.autoMargin && ImagePipeline.getSource()) {
          // Seed manual values with current exact unclipped margins so nothing jumps or clips!
          const block = GelRenderer.computePanelsBlock(getActiveGelCanvas(), appState, false);
          const exact = GelRenderer.computeExactAutoMargins(block, appState);
          appState.layout.marginTop = exact.mTop;
          appState.layout.marginBottom = exact.mBot;
          appState.layout.marginLeft = exact.mLeft;
          appState.layout.marginRight = exact.mRight;
        }
        appState.layout.autoMargin = isAuto;
        syncAdjustUI(); requestDraw(); HistoryManager.push(appState);
      });
    });

    $('slExtraPad').addEventListener('input', (e) => {
      appState.layout.extraPadding = parseInt(e.target.value) || 0;
      $('valExtraPad').textContent = appState.layout.extraPadding + 'px';
      requestDraw();
    });
    $('slExtraPad').addEventListener('change', () => HistoryManager.push(appState));

    ['T', 'B', 'L', 'R'].forEach((k, idx) => {
      const prop = ['marginTop', 'marginBottom', 'marginLeft', 'marginRight'][idx];
      $('numMargin' + k).addEventListener('input', (e) => {
        appState.layout[prop] = Math.max(0, parseInt(e.target.value) || 0);
        requestDraw();
      });
      $('numMargin' + k).addEventListener('change', () => HistoryManager.push(appState));
    });

    $('btnPadExpand').addEventListener('click', () => {
      appState.layout.marginTop += 30; appState.layout.marginBottom += 30;
      appState.layout.marginLeft += 30; appState.layout.marginRight += 30;
      syncAdjustUI(); requestDraw(); HistoryManager.push(appState);
    });
    $('btnPadShrink').addEventListener('click', () => {
      appState.layout.marginTop = Math.max(0, appState.layout.marginTop - 20);
      appState.layout.marginBottom = Math.max(0, appState.layout.marginBottom - 20);
      appState.layout.marginLeft = Math.max(0, appState.layout.marginLeft - 20);
      appState.layout.marginRight = Math.max(0, appState.layout.marginRight - 20);
      syncAdjustUI(); requestDraw(); HistoryManager.push(appState);
    });
    $('btnFitAllManual').addEventListener('click', () => {
      if (!ImagePipeline.getSource()) return;
      const block = GelRenderer.computePanelsBlock(getActiveGelCanvas(), appState, false);
      const exact = GelRenderer.computeExactAutoMargins(block, appState);
      appState.layout.marginTop = exact.mTop;
      appState.layout.marginBottom = exact.mBot;
      appState.layout.marginLeft = exact.mLeft;
      appState.layout.marginRight = exact.mRight;
      syncAdjustUI(); requestDraw(); fitView(); HistoryManager.push(appState);
    });

    document.querySelectorAll('#bgModeSeg .seg-btn').forEach(btn => {
      btn.addEventListener('click', () => { applyBgColor(btn.dataset.bg, true); syncAllUI(); requestDraw(); });
    });
    $('slBorderWidth').addEventListener('input', (e) => { appState.layout.borderWidth = parseFloat(e.target.value); $('valBorderWidth').textContent = appState.layout.borderWidth + 'px'; requestDraw(); });
    $('clrBorder').addEventListener('input', (e) => { appState.layout.borderColor = e.target.value; requestDraw(); });
    $('selFont').addEventListener('change', (e) => { appState.layout.fontFamily = e.target.value; requestDraw(); });

    // --- WB STACK COLLAGE CONTROLS (Feature 2) ---
    $('chkWbEnabled').addEventListener('change', (e) => {
      appState.wbStack.enabled = e.target.checked;
      if (appState.wbStack.enabled) {
        appState.multichannel.enabled = false;
        if (!appState.wbStack.panels.length && ImagePipeline.getSource()) {
          seedWbPanelFromCurrentGel();
        }
      }
      syncAllUI(); reprocessAndDraw(true); HistoryManager.push(appState, t('wbStackTab')); fitView();
    });
    $('btnAddWbPanel').addEventListener('click', () => { pendingReplaceWbPanelId = null; $('wbPanelFileInput').click(); });
    $('wbPanelFileInput').addEventListener('change', (e) => { if (e.target.files?.length) addWbPanelFiles(e.target.files); e.target.value = ''; });
    $('btnWbDemo').addEventListener('click', () => loadDemo('wbstack'));
    $('slWbWidth').addEventListener('input', (e) => {
      appState.wbStack.targetWidth = parseInt(e.target.value, 10) || 440;
      $('valWbWidth').textContent = appState.wbStack.targetWidth + 'px';
      syncWbStackUI(); requestDraw();
    });
    $('slWbWidth').addEventListener('change', () => HistoryManager.push(appState, t('wbStackTab')));
    $('slWbGap').addEventListener('input', (e) => {
      appState.wbStack.gap = parseInt(e.target.value, 10) || 0;
      $('valWbGap').textContent = appState.wbStack.gap + 'px';
      requestDraw();
    });
    $('slWbGap').addEventListener('change', () => HistoryManager.push(appState, t('wbStackTab')));
    $('selWbTitlePos').addEventListener('change', (e) => {
      appState.wbStack.titlePos = e.target.value;
      appState.wbStack.titleOffsetX = 0;
      appState.wbStack.titleOffsetY = 0;
      syncWbStackUI(); HistoryManager.push(appState, t('wbStackTab')); requestDraw();
    });
    $('slWbTitleFs').addEventListener('input', (e) => {
      appState.wbStack.titleFontSize = parseInt(e.target.value, 10) || 16;
      $('valWbTitleFs').textContent = appState.wbStack.titleFontSize + 'px';
      requestDraw();
    });
    $('slWbTitleFs').addEventListener('change', () => HistoryManager.push(appState, t('wbStackTab')));
    $('chkWbTitleBold').addEventListener('change', (e) => {
      appState.wbStack.titleBold = e.target.checked;
      HistoryManager.push(appState, t('wbStackTab')); requestDraw();
    });
    $('slWbTitleOx').addEventListener('input', (e) => {
      appState.wbStack.titleOffsetX = parseInt(e.target.value, 10) || 0;
      $('valWbTitleOx').textContent = appState.wbStack.titleOffsetX + 'px';
      requestDraw();
    });
    $('slWbTitleOx').addEventListener('change', () => HistoryManager.push(appState, t('histWbTitlePos')));
    $('slWbTitleOy').addEventListener('input', (e) => {
      appState.wbStack.titleOffsetY = parseInt(e.target.value, 10) || 0;
      $('valWbTitleOy').textContent = appState.wbStack.titleOffsetY + 'px';
      requestDraw();
    });
    $('slWbTitleOy').addEventListener('change', () => HistoryManager.push(appState, t('histWbTitlePos')));
    $('btnResetWbTitlePos').addEventListener('click', () => {
      appState.wbStack.titleOffsetX = 0; appState.wbStack.titleOffsetY = 0;
      syncWbStackUI(); HistoryManager.push(appState, t('histWbTitlePos')); requestDraw();
    });
    $('chkWbUnitTopOnly').addEventListener('change', (e) => {
      appState.wbStack.unitTopOnly = e.target.checked;
      HistoryManager.push(appState, t('wbStackTab')); requestDraw();
    });
    $('chkWbLockAspect').addEventListener('change', (e) => {
      appState.wbStack.lockCropAspect = e.target.checked;
      HistoryManager.push(appState, t('wbUniformCropTitle'));
    });
    $('btnWbMatchHeight').addEventListener('click', matchAllWbStripHeights);
    $('btnWbCopyCropAll').addEventListener('click', copyCropToAllWbStrips);

    // --- MULTI-CHANNEL CONTROLS ---
    $('chkMcEnabled').addEventListener('change', (e) => {
      appState.multichannel.enabled = e.target.checked;
      if (appState.multichannel.enabled) appState.wbStack.enabled = false;
      // If turning on multi-channel while a single gel is loaded and channel list is empty, seed Ch1 with current gel!
      if (appState.multichannel.enabled && !appState.multichannel.channels.length && ImagePipeline.getSource()) {
        const src = ImagePipeline.getSource();
        const id = uid('ch');
        ImagePipeline.setChannelSource(id, src);
        appState.multichannel.channels.push({
          id, name: src.fileName.replace(/\.[^.]+$/, '') || 'Channel 1',
          color: '#00ff55', visible: true, black: 2, white: 95, gain: 1.0, invert: false, offsetX: 0, offsetY: 0
        });
      }
      syncAllUI(); reprocessAndDraw(true); HistoryManager.push(appState); fitView();
    });
    $('btnAddChannel').addEventListener('click', () => { pendingReplaceChannelId = null; $('channelFileInput').click(); });
    $('channelFileInput').addEventListener('change', (e) => { if (e.target.files?.length) addChannelFiles(e.target.files); e.target.value = ''; });
    $('btnMcDemo').addEventListener('click', () => loadDemo('multichannel'));
    $('selMcLayout').addEventListener('change', (e) => { appState.multichannel.layout = e.target.value; reprocessAndDraw(true); HistoryManager.push(appState); fitView(); });
    $('selMcBlend').addEventListener('change', (e) => { appState.multichannel.blend = e.target.value; reprocessAndDraw(true); HistoryManager.push(appState); });
    $('slMcGap').addEventListener('input', (e) => { appState.multichannel.gap = parseInt(e.target.value) || 0; $('valMcGap').textContent = appState.multichannel.gap + 'px'; requestDraw(); });
    $('slMcGap').addEventListener('change', () => HistoryManager.push(appState));
    $('chkMcShowMerge').addEventListener('change', (e) => { appState.multichannel.showMerge = e.target.checked; reprocessAndDraw(true); HistoryManager.push(appState); fitView(); });
    $('chkMcShowTitles').addEventListener('change', (e) => { appState.multichannel.showTitles = e.target.checked; requestDraw(); HistoryManager.push(appState); });

    // --- ANNOTATE CONTROLS ---
    $('chkLanesEnabled').addEventListener('change', (e) => { appState.lanes.enabled = e.target.checked; syncAnnotateUI(); HistoryManager.push(appState); requestDraw(); });
    $('numLaneCount').addEventListener('input', (e) => {
      const n = Math.max(1, Math.min(32, parseInt(e.target.value) || 1));
      appState.lanes.count = n; appState.lanes.customX = null;
      while (appState.lanes.labels.length < n) appState.lanes.labels.push(String(appState.lanes.labels.length));
      for (const r of appState.matrix.rows) {
        if (!Array.isArray(r.values)) r.values = [];
        while (r.values.length < n) r.values.push('-');
      }
      syncAnnotateUI(); requestDraw();
    });
    $('selLanePos').addEventListener('change', (e) => {
      appState.lanes.position = e.target.value;
      HistoryManager.push(appState); requestDraw();
    });
    // Floating Canvas Inline Editor keyboard & blur events (full Chinese IME support!)
    const inlineEd = $('canvasInlineEditor');
    if (inlineEd) {
      inlineEd.addEventListener('keydown', (e) => {
        if (e.isComposing || e.keyCode === 229) return;
        if (e.key === 'Enter') { e.preventDefault(); closeCanvasInlineEditor(true); }
        else if (e.key === 'Escape') { e.preventDefault(); closeCanvasInlineEditor(false); }
        else if (e.key === 'Tab') {
          e.preventDefault();
          const tabFn = activeInlineEditor?.onTab;
          const dir = e.shiftKey ? -1 : 1;
          closeCanvasInlineEditor(true);
          if (typeof tabFn === 'function') tabFn(dir);
        }
      });
      inlineEd.addEventListener('blur', () => closeCanvasInlineEditor(true));
    }

    const applyLaneNamesText = (rawText) => {
      const parts = parseMultiTokens(rawText);
      if (parts.length && parts.some(Boolean)) {
        const prevCount = appState.lanes.count;
        const nextCount = Math.max(1, Math.min(32, parts.length));
        appState.lanes.labels = parts;
        appState.lanes.count = nextCount;
        if (nextCount !== prevCount) appState.lanes.customX = null;
        $('numLaneCount').value = nextCount;
        appState.lanes.enabled = true;
        $('chkLanesEnabled').checked = true;
        $('lanesControls').style.display = 'block';
        renderMatrixList();
      }
      requestDraw();
    };
    $('txtLaneNames').addEventListener('input', (e) => {
      if (e.isComposing) return;
      applyLaneNamesText(e.target.value);
    });
    $('txtLaneNames').addEventListener('compositionend', (e) => applyLaneNamesText(e.target.value));
    $('txtLaneNames').addEventListener('change', () => HistoryManager.push(appState, t('lanesSection')));
    $('btnResetLanePos').addEventListener('click', () => {
      appState.lanes.customX = null; appState.lanes.startX = 0.08; appState.lanes.endX = 0.92;
      appState.lanes.offsetY = 0; appState.lanes.labelOffsets = {};
      syncAnnotateUI(); HistoryManager.push(appState, t('histLanePos')); requestDraw();
    });
    document.querySelectorAll('#laneAlignModeSeg .seg-btn').forEach(btn => btn.addEventListener('click', () => {
      appState.lanes.alignMode = btn.dataset.amode;
      syncAnnotateUI(); requestDraw();
    }));
    $('chkLaneGuides').addEventListener('change', (e) => {
      appState.lanes.showGuides = e.target.checked;
      requestDraw();
    });
    const shiftAllLanes = (deltaNorm) => {
      const l = appState.lanes;
      const xs = getLanePositions(l).slice();
      const minX = Math.min(...xs), maxX = Math.max(...xs);
      const clamped = Math.max(0.01 - minX, Math.min(0.99 - maxX, deltaNorm));
      l.customX = xs.map(u => +(u + clamped).toFixed(5));
      HistoryManager.push(appState, t('histLanePos')); requestDraw();
    };
    const scaleAllLanes = (factor) => {
      const l = appState.lanes;
      const xs = getLanePositions(l).slice();
      if (xs.length < 2) return;
      const center = (Math.min(...xs) + Math.max(...xs)) / 2;
      l.customX = xs.map(u => +Math.max(0.01, Math.min(0.99, center + (u - center) * factor)).toFixed(5));
      HistoryManager.push(appState, t('histLanePos')); requestDraw();
    };
    $('btnLaneShiftL').addEventListener('click', () => shiftAllLanes(-0.015));
    $('btnLaneShiftR').addEventListener('click', () => shiftAllLanes(0.015));
    $('btnLaneSpanNarrow').addEventListener('click', () => scaleAllLanes(0.95));
    $('btnLaneSpanWide').addEventListener('click', () => scaleAllLanes(1.05));
    document.querySelectorAll('#laneAngleSeg .seg-btn').forEach(btn => btn.addEventListener('click', () => {
      appState.lanes.angle = parseInt(btn.dataset.angle); syncAnnotateUI(); HistoryManager.push(appState); requestDraw();
    }));
    $('slLaneFont').addEventListener('input', (e) => { appState.lanes.fontSize = parseInt(e.target.value); $('valLaneFont').textContent = appState.lanes.fontSize + 'px'; requestDraw(); });
    $('slLaneOffsetY').addEventListener('input', (e) => { appState.lanes.offsetY = parseInt(e.target.value) || 0; $('valLaneOffsetY').textContent = appState.lanes.offsetY + 'px'; requestDraw(); });
    $('slLaneOffsetY').addEventListener('change', () => HistoryManager.push(appState));
    $('chkLaneBold').addEventListener('change', (e) => { appState.lanes.bold = e.target.checked; requestDraw(); });

    // --- INTERACTIVE TREATMENT MATRIX CONTROLS (- / + / Blank) ---
    $('chkMatrixEnabled').addEventListener('change', (e) => {
      appState.matrix.enabled = e.target.checked;
      if (appState.matrix.enabled && !appState.matrix.rows.length) {
        const skipM = isFirstLaneMarker();
        appState.matrix.rows.push({
          id: uid('mx'), title: 'Treatment 1',
          values: Array.from({ length: appState.lanes.count }, (_, i) => (skipM && i === 0) ? '' : (i % 2 === 0 ? '-' : '+'))
        });
      }
      syncAnnotateUI(); HistoryManager.push(appState); requestDraw();
    });
    $('btnAddMatrixRow').addEventListener('click', () => {
      appState.matrix.enabled = true;
      const skipM = isFirstLaneMarker();
      appState.matrix.rows.push({
        id: uid('mx'),
        type: 'symbol',
        title: (currentLang === 'zh' ? `处理 ${appState.matrix.rows.length + 1}` : `Treatment ${appState.matrix.rows.length + 1}`),
        values: Array.from({ length: appState.lanes.count }, (_, i) => (skipM && i === 0) ? '' : '-')
      });
      syncAnnotateUI(); HistoryManager.push(appState, t('matrixSection')); requestDraw();
    });
    $('btnAddMatrixTextRow').addEventListener('click', () => {
      appState.matrix.enabled = true;
      const skipM = isFirstLaneMarker();
      appState.matrix.rows.push({
        id: uid('mx'),
        type: 'text',
        title: (currentLang === 'zh' ? '浓度 (μM)' : 'Conc (μM)'),
        values: Array.from({ length: appState.lanes.count }, (_, i) => (skipM && i === 0) ? '' : '')
      });
      syncAnnotateUI(); HistoryManager.push(appState, t('matrixSection')); requestDraw();
    });
    $('btnAddMatrixWedgeRow').addEventListener('click', () => {
      appState.matrix.enabled = true;
      const n = Math.max(1, appState.lanes.count);
      const start = (isFirstLaneMarker() && n > 1) ? 1 : 0;
      appState.matrix.rows.push({
        id: uid('mx'),
        type: 'wedge',
        title: (currentLang === 'zh' ? '剂量梯度' : 'Dose'),
        wedgeStart: start,
        wedgeEnd: Math.max(start, n - 1),
        wedgeDir: 'asc',
        wedgeStyle: 'solid',
        values: []
      });
      syncAnnotateUI(); HistoryManager.push(appState, t('matrixSection')); requestDraw();
    });
    $('btnMxTpl2x2').addEventListener('click', () => {
      const n = Math.max(1, appState.lanes.count);
      const skipM = isFirstLaneMarker();
      const start = skipM ? 1 : 0;
      const rowA = [], rowB = [];
      for (let i = 0; i < n; i++) {
        if (i < start) { rowA.push(''); rowB.push(''); }
        else {
          const k = i - start;
          rowA.push(k % 2 === 1 ? '+' : '-');
          rowB.push(Math.floor(k / 2) % 2 === 1 ? '+' : '-');
        }
      }
      appState.matrix.enabled = true;
      appState.matrix.rows = [
        { id: uid('mx'), type: 'symbol', title: 'Drug A', values: rowA },
        { id: uid('mx'), type: 'symbol', title: 'Drug B', values: rowB }
      ];
      syncAnnotateUI(); HistoryManager.push(appState, t('matrixSection')); requestDraw();
    });
    $('btnMxTplDose').addEventListener('click', () => {
      const n = Math.max(1, appState.lanes.count);
      const skipM = isFirstLaneMarker();
      const start = (skipM && n > 1) ? 1 : 0;
      const doses = ['0', '1', '5', '10', '20', '50', '100', '200'];
      const r2 = [];
      for (let i = 0; i < n; i++) {
        if (i < start) r2.push('');
        else {
          const k = i - start;
          r2.push(doses[k] || String(k * 10));
        }
      }
      appState.matrix.enabled = true;
      appState.matrix.rows = [
        { id: uid('mx'), type: 'wedge', title: 'Drug', wedgeStart: Math.min(n - 1, start + 1), wedgeEnd: n - 1, wedgeDir: 'asc', wedgeStyle: 'solid', values: [] },
        { id: uid('mx'), type: 'text', title: 'Conc (μM)', values: r2 }
      ];
      syncAnnotateUI(); HistoryManager.push(appState, t('matrixSection')); requestDraw();
    });
    $('slMxFont').addEventListener('input', (e) => { appState.matrix.fontSize = parseInt(e.target.value) || 13; $('valMxFont').textContent = appState.matrix.fontSize + 'px'; requestDraw(); });
    $('slMxRowH').addEventListener('input', (e) => { appState.matrix.rowHeight = parseInt(e.target.value) || 22; $('valMxRowH').textContent = appState.matrix.rowHeight + 'px'; requestDraw(); });
    $('slMxOffsetY').addEventListener('input', (e) => { appState.matrix.offsetY = parseInt(e.target.value) || 0; $('valMxOffsetY').textContent = appState.matrix.offsetY + 'px'; requestDraw(); });
    $('slMxOffsetY').addEventListener('change', () => HistoryManager.push(appState));
    $('slMxTitleX').addEventListener('input', (e) => { appState.matrix.titleOffsetX = parseInt(e.target.value) || 0; $('valMxTitleX').textContent = appState.matrix.titleOffsetX + 'px'; requestDraw(); });
    $('slMxTitleX').addEventListener('change', () => HistoryManager.push(appState));
    $('btnResetMxPos').addEventListener('click', () => { appState.matrix.offsetY = 0; appState.matrix.titleOffsetX = 0; syncAnnotateUI(); HistoryManager.push(appState); requestDraw(); });
    $('chkMxDivider').addEventListener('change', (e) => { appState.matrix.showDivider = e.target.checked; HistoryManager.push(appState); requestDraw(); });
    $('chkMxRowLines').addEventListener('change', (e) => { appState.matrix.showRowLines = e.target.checked; HistoryManager.push(appState); requestDraw(); });
    $('selMxAlign').addEventListener('change', (e) => { appState.matrix.titleAlign = e.target.value; HistoryManager.push(appState); requestDraw(); });
    $('btnAddBracket').addEventListener('click', () => {
      appState.lanes.enabled = true;
      appState.brackets.push({ id: uid('br'), startLane: 0, endLane: Math.min(appState.lanes.count - 1, 2), label: 'Group ' + (appState.brackets.length + 1), rowLevel: 0, color: appState.layout.textColor || '#111111', fontSize: 12 });
      syncAnnotateUI(); HistoryManager.push(appState); requestDraw();
    });
    // --- MARKER REFERENCE PHOTO OVERLAY CONTROLS (Feature 1) ---
    $('btnImportMarkerRef').addEventListener('click', () => {
      if (!ImagePipeline.getSource()) return;
      pendingMarkerRefKey = getActiveEditTarget(appState).markerRefKey;
      $('markerRefFileInput').click();
    });
    $('markerRefFileInput').addEventListener('change', (e) => {
      if (e.target.files?.[0]) loadMarkerRefFile(e.target.files[0]);
      e.target.value = '';
    });
    $('btnClearMarkerRef').addEventListener('click', () => {
      const tgt = getActiveEditTarget(appState);
      ImagePipeline.removeMarkerRefSource(tgt.markerRefKey);
      Object.assign(tgt.markerRef, createDefaultMarkerRef());
      syncAllUI(); reprocessAndDraw(false); HistoryManager.push(appState, t('histMarkerRef'));
    });
    $('chkMarkerRefEnabled').addEventListener('change', (e) => {
      const tgt = getActiveEditTarget(appState);
      tgt.markerRef.enabled = e.target.checked;
      syncWbStackUI(); requestDraw(); HistoryManager.push(appState, t('histMarkerRef'));
    });
    $('slMarkerRefOp').addEventListener('input', (e) => {
      const v = parseInt(e.target.value, 10) || 50;
      getActiveEditTarget(appState).markerRef.opacity = v / 100;
      $('valMarkerRefOp').textContent = v + '%';
      requestDraw();
    });
    $('slMarkerRefOp').addEventListener('change', () => HistoryManager.push(appState, t('histMarkerRef')));
    $('selMarkerRefBlend').addEventListener('change', (e) => {
      getActiveEditTarget(appState).markerRef.blend = e.target.value;
      requestDraw(); HistoryManager.push(appState, t('histMarkerRef'));
    });
    $('numMarkerRefOx').addEventListener('input', (e) => {
      getActiveEditTarget(appState).markerRef.offsetX = parseInt(e.target.value, 10) || 0;
      requestDraw();
    });
    $('numMarkerRefOy').addEventListener('input', (e) => {
      getActiveEditTarget(appState).markerRef.offsetY = parseInt(e.target.value, 10) || 0;
      requestDraw();
    });
    $('chkMarkerRefHideExp').addEventListener('change', (e) => {
      getActiveEditTarget(appState).markerRef.hideOnExport = e.target.checked;
      HistoryManager.push(appState, t('histMarkerRef'));
    });

    $('btnAddMarker').addEventListener('click', () => {
      const tgt = getActiveEditTarget(appState);
      const mkList = tgt.markers;
      const defaultPreset = tgt.isWbPanel ? 'Protein 10-180' : 'DL2000';
      const defaultSide = mkList.some(m => m.side === 'left') ? 'right' : 'left';
      const p = LADDER_PRESETS[defaultPreset] || LADDER_PRESETS['DL2000'];
      const logMax = Math.log10(Math.max(...p.bands)), logMin = Math.log10(Math.min(...p.bands));
      const mk = {
        id: uid('mk'), side: defaultSide, unit: p.unit, presetName: defaultPreset,
        fontSize: 13, tickLength: 7, color: appState.layout.textColor || '#111111', showUnitHeader: true,
        bands: p.bands.map(v => ({ id: uid('mb'), value: v, label: String(v), y: +(0.15 + ((logMax - Math.log10(v)) / (logMax - logMin)) * 0.70).toFixed(4) }))
      };
      mkList.push(mk); uiState.activeMarkerId = mk.id;
      syncAnnotateUI(); renderAnalysisPanels(); HistoryManager.push(appState); requestDraw();
    });
    $('btnClearAnno').addEventListener('click', () => {
      appState.annotations = []; uiState.selectedAnnoId = null; renderAnnoInspector(); HistoryManager.push(appState); requestDraw();
    });

    // --- ANALYZE CONTROLS ---
    $('btnToggleMeasureBand').addEventListener('click', () => {
      if (uiState.tool === 'measureBand') setTool('select');
      else { if (!GelAnalysis.getCalibration(getActiveEditTarget(appState).markers)) { toast(t('needMarkerToast'), 3200); return; } setTool('measureBand'); }
    });
    $('btnClearMeasures').addEventListener('click', () => { appState.analysis.measurements = []; renderAnalysisPanels(); requestDraw(); });

    const recomputeDensAndSync = (pushHist = true, histLbl = null) => {
      GelAnalysis.recomputeAllRois(appState.analysis);
      renderAnalysisPanels();
      if (pushHist) HistoryManager.push(appState, histLbl || t('histDensEdit'));
      requestDraw();
    };
    $('selDensSource').addEventListener('change', (e) => {
      GelAnalysis.ensureDensState(appState.analysis);
      appState.analysis.densConfig.source = e.target.value;
      recomputeDensAndSync(true);
    });
    $('selDensBgMode').addEventListener('change', (e) => {
      GelAnalysis.ensureDensState(appState.analysis);
      appState.analysis.densConfig.bgMode = e.target.value;
      recomputeDensAndSync(true);
    });
    $('slDensBgPad').addEventListener('input', (e) => {
      GelAnalysis.ensureDensState(appState.analysis);
      appState.analysis.densConfig.bgPadPx = parseInt(e.target.value) || 4;
      $('valDensBgPad').textContent = appState.analysis.densConfig.bgPadPx + 'px';
      recomputeDensAndSync(false);
    });
    $('slDensBgPad').addEventListener('change', () => HistoryManager.push(appState));
    $('selDensPolarity').addEventListener('change', (e) => {
      GelAnalysis.ensureDensState(appState.analysis);
      appState.analysis.densConfig.polarity = e.target.value;
      recomputeDensAndSync(true);
    });
    $('chkDensSplitBands').addEventListener('change', (e) => {
      GelAnalysis.ensureDensState(appState.analysis);
      appState.analysis.densConfig.splitBands = e.target.checked;
      recomputeDensAndSync(true);
    });
    $('slDensSens').addEventListener('input', (e) => {
      GelAnalysis.ensureDensState(appState.analysis);
      appState.analysis.densConfig.peakSensitivity = parseInt(e.target.value) || 45;
      $('valDensSens').textContent = appState.analysis.densConfig.peakSensitivity + '%';
      recomputeDensAndSync(false);
    });
    $('slDensSens').addEventListener('change', () => HistoryManager.push(appState, t('histDensEdit')));
    $('btnOpenDensTable').addEventListener('click', () => {
      GelAnalysis.recomputeAllRois(appState.analysis);
      renderDensTableModal();
      $('densTableModal').classList.add('open');
    });
    $('btnCloseDensModal').addEventListener('click', () => $('densTableModal').classList.remove('open'));
    $('densTableModal').addEventListener('click', (e) => { if (e.target === $('densTableModal')) $('densTableModal').classList.remove('open'); });
    $('btnDensModalCsv').addEventListener('click', async () => {
      if (!appState.analysis.rois.length) return;
      await copyTextSafe(GelAnalysis.roisToCsv(appState.analysis, ','));
      toast(t('copiedCsvToast'));
    });
    $('btnDensModalTsv').addEventListener('click', async () => {
      if (!appState.analysis.rois.length) return;
      await copyTextSafe(GelAnalysis.roisToCsv(appState.analysis, '\t'));
      toast(t('copiedTsvToast'));
    });

    // --- CANVAS SCROLLBARS (Interactive Horizontal & Vertical Panning) ---
    const bindScrollbar = (axis) => {
      const track = $(axis === 'x' ? 'scrollTrackX' : 'scrollTrackY');
      const thumb = $(axis === 'x' ? 'scrollThumbX' : 'scrollThumbY');
      if (!track || !thumb) return;
      let sbDrag = null;
      thumb.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
        thumb.setPointerCapture(e.pointerId);
        sbDrag = {
          startPos: axis === 'x' ? e.clientX : e.clientY,
          origPan: axis === 'x' ? uiState.panX : uiState.panY,
          minPan: axis === 'x' ? scrollState.minPanX : scrollState.minPanY,
          maxPan: axis === 'x' ? scrollState.maxPanX : scrollState.maxPanY,
          usable: axis === 'x' ? scrollState.usableW : scrollState.usableH
        };
      });
      thumb.addEventListener('pointermove', (e) => {
        if (!sbDrag) return;
        const delta = (axis === 'x' ? e.clientX : e.clientY) - sbDrag.startPos;
        const span = Math.max(1, sbDrag.maxPan - sbDrag.minPan);
        const nextPan = Math.max(sbDrag.minPan, Math.min(sbDrag.maxPan, sbDrag.origPan - (delta / sbDrag.usable) * span));
        if (axis === 'x') uiState.panX = nextPan; else uiState.panY = nextPan;
        requestDraw();
      });
      thumb.addEventListener('pointerup', () => { sbDrag = null; });
      track.addEventListener('pointerdown', (e) => {
        if (e.target === thumb) return;
        const rect = track.getBoundingClientRect();
        const frac = axis === 'x'
          ? Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)))
          : Math.max(0, Math.min(1, (e.clientY - rect.top) / Math.max(1, rect.height)));
        const minP = axis === 'x' ? scrollState.minPanX : scrollState.minPanY;
        const maxP = axis === 'x' ? scrollState.maxPanX : scrollState.maxPanY;
        const nextPan = maxP - frac * (maxP - minP);
        if (axis === 'x') uiState.panX = nextPan; else uiState.panY = nextPan;
        requestDraw();
      });
    };
    bindScrollbar('x');
    bindScrollbar('y');
    document.querySelectorAll('#densChartSeg .seg-btn').forEach(btn => btn.addEventListener('click', () => {
      GelAnalysis.ensureDensState(appState.analysis);
      appState.analysis.densConfig.chartMode = btn.dataset.cmode;
      renderAnalysisPanels();
    }));
    $('btnAddDensGroup').addEventListener('click', () => {
      GelAnalysis.ensureDensState(appState.analysis);
      const idx = appState.analysis.groups.length;
      const ng = {
        id: uid('grp'),
        name: (currentLang === 'zh' ? `条带组 ${idx + 1}` : `Band Group ${idx + 1}`),
        color: GROUP_COLORS[idx % GROUP_COLORS.length],
        isControl: false,
        refRoiId: null
      };
      appState.analysis.groups.push(ng);
      appState.analysis.activeGroupId = ng.id;
      uiState.densDrawBgMode = false;
      setTool('dens');
      recomputeDensAndSync(true);
    });
    $('btnDrawBgRoi').addEventListener('click', () => {
      GelAnalysis.ensureDensState(appState.analysis);
      uiState.densDrawBgMode = !uiState.densDrawBgMode;
      if (uiState.densDrawBgMode) {
        appState.analysis.densConfig.bgMode = 'manualRoi';
        setTool('dens');
        toast(t('densDrawBgHint'), 2600);
      }
      renderAnalysisPanels();
    });
    $('btnCloneRoi').addEventListener('click', () => {
      GelAnalysis.ensureDensState(appState.analysis);
      const rois = appState.analysis.rois;
      const src = rois.find(r => r.id === uiState.selectedRoiId && !r.isBg)
        || rois.filter(r => !r.isBg && r.groupId === appState.analysis.activeGroupId).slice(-1)[0]
        || rois.filter(r => !r.isBg).slice(-1)[0];
      if (!src) return;
      const stepX = appState.lanes.enabled && appState.lanes.count > 1 ? (appState.lanes.endX - appState.lanes.startX) / (appState.lanes.count - 1) : src.w + 0.03;
      const nx = Math.min(1 - src.w, src.x + stepX);
      const next = {
        id: uid('roi'), label: getAutoBandLabel(src.groupId, nx + src.w / 2),
        groupId: src.groupId, isBg: false,
        x: nx, y: src.y, w: src.w, h: src.h, netIntDen: 0, relative: 1
      };
      rois.push(next); uiState.selectedRoiId = next.id;
      recomputeDensAndSync(true);
    });
    $('btnFillLanesRoi').addEventListener('click', () => {
      GelAnalysis.ensureDensState(appState.analysis);
      const rois = appState.analysis.rois;
      const src = rois.find(r => r.id === uiState.selectedRoiId && !r.isBg)
        || rois.filter(r => !r.isBg && r.groupId === appState.analysis.activeGroupId).slice(-1)[0];
      if (!src) { toast(t('densNeedSeedRoi'), 2600); return; }
      const xs = getLanePositions(appState.lanes);
      const srcCx = src.x + src.w / 2;
      let startIdx = 0, bestD = 999;
      for (let i = 0; i < xs.length; i++) {
        const d = Math.abs(xs[i] - srcCx);
        if (d < bestD) { bestD = d; startIdx = i; }
      }
      let added = 0;
      for (let i = startIdx + 1; i < xs.length; i++) {
        const tx = Math.max(0, Math.min(1 - src.w, xs[i] - src.w / 2));
        // Avoid duplicating if a box in same group already overlaps this lane
        const dup = rois.some(r => !r.isBg && r.groupId === src.groupId && Math.abs((r.x + r.w / 2) - xs[i]) < src.w * 0.5);
        if (dup) continue;
        const lbl = (appState.lanes.labels[i] || '').trim() || `B${rois.filter(r => !r.isBg && r.groupId === src.groupId).length + 1}`;
        rois.push({
          id: uid('roi'), label: lbl, groupId: src.groupId, isBg: false,
          x: tx, y: src.y, w: src.w, h: src.h, netIntDen: 0, relative: 1
        });
        added++;
      }
      if (added > 0) {
        recomputeDensAndSync(true);
        toast(t('densFilledLanesToast').replace('{n}', String(added)));
      }
    });
    $('btnCopyCsv').addEventListener('click', async () => {
      if (!appState.analysis.rois.length) return;
      await copyTextSafe(GelAnalysis.roisToCsv(appState.analysis));
      toast(t('copiedCsvToast'));
    });
    $('btnClearRois').addEventListener('click', () => {
      appState.analysis.rois = []; appState.analysis.refRoiId = null; uiState.selectedRoiId = null;
      for (const g of (appState.analysis.groups || [])) g.refRoiId = null;
      recomputeDensAndSync(true);
    });

    // Click on 1D Profile Chart to directly select a sub-band!
    $('profileCanvas').addEventListener('click', (e) => {
      GelAnalysis.ensureDensState(appState.analysis);
      if ((appState.analysis.densConfig.chartMode || 'profile') !== 'profile') return;
      const rois = (appState.analysis.rois || []).filter(r => !r.isBg);
      const sel = rois.find(r => r.id === uiState.selectedRoiId) || rois[rois.length - 1];
      if (!sel || !sel.bands || !sel.bands.length) return;
      const rect = $('profileCanvas').getBoundingClientRect();
      const x = ((e.clientX - rect.left) / Math.max(1, rect.width)) * $('profileCanvas').width;
      const frac = Math.max(0, Math.min(1, (x - 8) / Math.max(1, $('profileCanvas').width - 16)));
      const hitB = sel.bands.find(b => frac >= b.y0 && frac <= b.y1);
      if (hitB) {
        uiState.selectedRoiId = sel.id;
        uiState.selectedBandId = hitB.id;
        renderAnalysisPanels(); requestDraw();
      }
    });

    // Keyboard Shortcuts
    window.addEventListener('keydown', (e) => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;
      if (e.code === 'Space') { spaceDown = true; $('canvasStage').style.cursor = 'grab'; return; }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) $('btnRedo').click(); else $('btnUndo').click(); return; }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); $('btnRedo').click(); return; }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'h') { e.preventDefault(); $('btnHistory').click(); return; }
      if (e.key === 'Escape') { $('exportModal').classList.remove('open'); $('updateModal').classList.remove('open'); $('densTableModal').classList.remove('open'); closeConfirmModal(); if (uiState.tool !== 'select') { setTool('select'); fitView(); } return; }
      if (e.key === 'Enter' && uiState.tool === 'crop') { $('btnBannerApply').click(); return; }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (uiState.selectedAnnoId) {
          appState.annotations = appState.annotations.filter(a => a.id !== uiState.selectedAnnoId);
          uiState.selectedAnnoId = null; renderAnnoInspector(); HistoryManager.push(appState); requestDraw();
        } else if (uiState.selectedRoiId) {
          appState.analysis.rois = appState.analysis.rois.filter(r => r.id !== uiState.selectedRoiId);
          uiState.selectedRoiId = null; GelAnalysis.recomputeAllRois(appState.analysis); renderAnalysisPanels(); HistoryManager.push(appState); requestDraw();
        }
        return;
      }
      const keyMap = { v: 'select', h: 'pan', c: 'crop', m: 'marker', l: 'lane', a: 'arrow', k: 'triangle', p: 'pointer', r: 'rect', t: 'text', d: 'dens' };
      const mapped = keyMap[e.key.toLowerCase()];
      if (mapped && !e.ctrlKey && !e.metaKey && !e.altKey) setTool(mapped);
    });
    window.addEventListener('keyup', (e) => {
      if (e.code === 'Space') { spaceDown = false; $('canvasStage').style.cursor = uiState.tool === 'pan' ? 'grab' : 'default'; }
    });
    window.addEventListener('resize', () => requestDraw());
  }

  const verBadge = $('appVersionBadge');
  if (verBadge) verBadge.textContent = GELTOOL_VERSION;
  applyI18n();
  bindEvents();
  syncAllUI();
  updateDocActionButtons();
  resizeViewportCanvas();
  // Silent background check against ChenSTeam/Some_tools/versions.json (zero noise if offline)
  setTimeout(() => {
    if (typeof AutoUpdater !== 'undefined') {
      AutoUpdater.check({ silent: true }).then((res) => {
        if (res && res.status === 'update' && !res.skipped) {
          const badge = $('appVersionBadge');
          if (badge) {
            badge.classList.add('has-update');
            badge.textContent = `${GELTOOL_VERSION} · ↑ ${res.remoteVer}`;
            badge.title = `${t('updNewAvailable')}: ${res.remoteVer}`;
          }
        }
      }).catch(() => {});
    }
  }, 1200);
})();
