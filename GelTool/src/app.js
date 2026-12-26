// GelTool Main Interactive Application Controller (UI Events, Canvas Interaction, Matrix Editor & Shortcuts)
// GelTool 主交互控制器（界面绑定、画布交互、处理矩阵编辑器与快捷键管理）

(() => {
  const $ = (id) => document.getElementById(id);
  const mainCanvas = $('mainCanvas');
  const mainCtx = mainCanvas.getContext('2d');
  const histCanvas = $('histCanvas');
  const histCtx = histCanvas.getContext('2d');

  let currentLayout = null;
  let drag = null;
  let spaceDown = false;
  let pendingReplaceChannelId = null;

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
    const layout = GelRenderer.computeLayout(gelCvs, appState, uiState.tool === 'crop');
    const pad = 34;
    const scale = Math.min((vw - pad * 2) / layout.totalW, (vh - pad * 2) / layout.totalH, 3);
    uiState.zoom = Math.max(0.08, scale);
    uiState.panX = (vw - layout.totalW * uiState.zoom) / 2;
    uiState.panY = (vh - layout.totalH * uiState.zoom) / 2;
    updateZoomDisplay();
    requestDraw();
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
    ImagePipeline.process(appState.adjust, appState.multichannel);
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
      return;
    }

    const gelCvs = getActiveGelCanvas();
    const { rawCroppedCanvas } = ImagePipeline.getCanvases();

    mainCtx.translate(uiState.panX, uiState.panY);
    mainCtx.scale(uiState.zoom, uiState.zoom);

    const layout = GelRenderer.computeLayout(gelCvs, appState, uiState.tool === 'crop');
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

    GelRenderer.renderFigure(mainCtx, gelCvs, rawCroppedCanvas, appState, {
      isExport: false,
      tool: uiState.tool,
      showGrid: uiState.showGrid,
      compareRaw: uiState.compareRaw,
      compareSplit: uiState.compareSplit,
      selectedAnnoId: uiState.selectedAnnoId,
      selectedRoiId: uiState.selectedRoiId,
      activeDragGuideY: uiState.activeDragGuideY,
      tempCrop: uiState.tempCrop
    });

    mainCtx.restore();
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

    const bx = (appState.adjust.black / 100) * w;
    const wx = (appState.adjust.white / 100) * w;
    histCtx.fillStyle = 'rgba(0, 0, 0, 0.35)';
    histCtx.fillRect(0, 0, bx, h);
    histCtx.fillRect(wx, 0, w - wx, h);

    histCtx.strokeStyle = '#3b82f6';
    histCtx.lineWidth = 1.6;
    histCtx.beginPath();
    const invGamma = 1 / Math.max(0.15, appState.adjust.gamma);
    for (let px = 0; px <= w; px += 2) {
      const norm = px / w;
      const b0 = appState.adjust.black / 100;
      const w0 = Math.max(b0 + 0.005, appState.adjust.white / 100);
      let v = Math.max(0, Math.min(1, (norm - b0) / (w0 - b0)));
      v = Math.pow(v, invGamma);
      if (appState.adjust.invert) v = 1 - v;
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

    $('histMinLbl').textContent = `Min: ${appState.adjust.black.toFixed(1)}%`;
    $('histGammaLbl').textContent = `γ: ${appState.adjust.gamma.toFixed(2)}`;
    $('histMaxLbl').textContent = `Max: ${appState.adjust.white.toFixed(1)}%`;
  }

  let histDrag = null;
  histCanvas.addEventListener('pointerdown', (e) => {
    if (!ImagePipeline.getSource()) return;
    const rect = histCanvas.getBoundingClientRect();
    const pct = Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100));
    histDrag = Math.abs(pct - appState.adjust.black) <= Math.abs(pct - appState.adjust.white) ? 'black' : 'white';
    histCanvas.setPointerCapture(e.pointerId);
    updateHistDrag(pct);
  });
  histCanvas.addEventListener('pointermove', (e) => {
    if (!histDrag) return;
    const rect = histCanvas.getBoundingClientRect();
    updateHistDrag(Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100)));
  });
  histCanvas.addEventListener('pointerup', () => {
    if (histDrag) { histDrag = null; HistoryManager.push(appState); }
  });
  function updateHistDrag(pct) {
    if (histDrag === 'black') appState.adjust.black = Math.min(appState.adjust.white - 1, +pct.toFixed(1));
    else appState.adjust.white = Math.max(appState.adjust.black + 1, +pct.toFixed(1));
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
    // Switch to dark background by default for fluorescence if newly enabled
    if (appState.multichannel.channels.length >= 2 && appState.layout.bgColor === '#ffffff') {
      applyBgColor('#000000', false);
    }
    syncAllUI();
    reprocessAndDraw(true);
    HistoryManager.push(appState);
    fitView();
  }

  function onSourceLoaded(imgObj, isTiff, customSetup = null, channelsData = null) {
    ImagePipeline.clearChannelSources();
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

    if (customSetup) {
      if (customSetup.preset) applyPresetToState(customSetup.preset, false);
      if (customSetup.multichannel) Object.assign(appState.multichannel, customSetup.multichannel);
      if (customSetup.lanes) Object.assign(appState.lanes, customSetup.lanes);
      if (customSetup.matrix) Object.assign(appState.matrix, customSetup.matrix);
      if (customSetup.brackets) appState.brackets = customSetup.brackets;
      if (customSetup.markers) appState.markers = customSetup.markers;
      if (customSetup.annotations) appState.annotations = customSetup.annotations;
      if (appState.markers.length) uiState.activeMarkerId = appState.markers[0].id;
    } else {
      ImagePipeline.process(appState.adjust, appState.multichannel);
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
    uiState.compareRaw = false;
    $('btnCompare').classList.remove('active');
    setTool('select');

    HistoryManager.clear();
    syncAllUI();
    reprocessAndDraw(true);
    HistoryManager.push(appState);
    fitView();
    if (channelsData) switchTab('channels');
    toast(`${t('loadedImgToast')}: ${imgObj.fileName}`);
  }

  async function loadProjectJson(proj) {
    if (!proj || !proj.sourceDataUrl || !proj.state) throw new Error('Invalid project file');
    ImagePipeline.clearChannelSources();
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

    appState = Object.assign(createDefaultState(), proj.state);
    uiState.activeMarkerId = appState.markers[0]?.id || null;
    uiState.selectedAnnoId = null;
    uiState.selectedRoiId = null;
    $('emptyState').classList.add('hidden');
    $('stImageInfo').textContent = `${src.fileName} (${src.width}×${src.height}, ${src.bitDepth}-bit)`;
    HistoryManager.clear();
    syncAllUI();
    reprocessAndDraw(true);
    HistoryManager.push(appState);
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
    }
  }

  // --- Tool & Tab Switching ---
  function setTool(tool) {
    if (uiState.tool === 'crop' && tool !== 'crop') uiState.tempCrop = null;
    uiState.tool = tool;
    document.querySelectorAll('#toolRail .tool-btn').forEach(b => b.classList.toggle('active', b.dataset.tool === tool));

    const banner = $('modeBanner'), applyBtn = $('btnBannerApply');
    if (tool === 'crop') {
      uiState.tempCrop = { ...appState.adjust.crop };
      $('modeBannerText').textContent = t('cropBanner');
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
    for (const br of appState.brackets) {
      if (['#ffffff', '#111111', '#000000'].includes(br.color)) br.color = autoTxt;
    }
    for (const an of appState.annotations) {
      if ((an.type === 'text' || an.type === 'pointer') && ['#ffffff', '#111111', '#000000'].includes(an.color)) {
        an.color = autoTxt;
      }
    }
    if (pushHistory) HistoryManager.push(appState);
  }

  function applyPresetToState(presetKey, pushHistory = true) {
    const p = GEL_PRESETS[presetKey];
    if (!p) return;
    appState.adjust.preset = presetKey;
    appState.adjust.channel = p.channel;
    appState.adjust.lut = p.lut;
    appState.adjust.invert = p.invert;
    appState.layout.borderWidth = p.borderWidth;
    applyBgColor(p.bgColor, false);
    appState.layout.borderColor = p.borderColor;
    syncAllUI();
    reprocessAndDraw(true);
    if (pushHistory) HistoryManager.push(appState);
  }

  function updateIntegrityBadge() {
    const a = appState.adjust;
    const nonlin = Math.abs(a.gamma - 1.0) > 0.005 || a.bgFlatten;
    const badge = $('stIntegrity');
    badge.className = 'status-badge ' + (nonlin ? 'warn' : 'ok');
    badge.textContent = nonlin ? t('nonlinearWarn') : t('linearOk');
    $('gammaWarnBox').classList.toggle('visible', Math.abs(a.gamma - 1.0) > 0.005);
  }

  // --- UI Sync ---
  function syncAdjustUI() {
    const a = appState.adjust;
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
    document.querySelectorAll('#laneAngleSeg .seg-btn').forEach(b => b.classList.toggle('active', Number(b.dataset.angle) === l.angle));

    const mx = appState.matrix;
    $('chkMatrixEnabled').checked = !!mx.enabled;
    $('slMxFont').value = mx.fontSize || 13;
    $('valMxFont').textContent = (mx.fontSize || 13) + 'px';
    $('slMxRowH').value = mx.rowHeight || 22;
    $('valMxRowH').textContent = (mx.rowHeight || 22) + 'px';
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
      if (!Array.isArray(row.values)) row.values = [];
      while (row.values.length < laneCount) row.values.push('-');

      const card = document.createElement('div');
      card.className = 'mx-row-card';

      const top = document.createElement('div');
      top.className = 'mx-row-top';
      top.innerHTML = `
        <input type="text" value="${escapeAttr(row.title)}" placeholder="${escapeAttr(t('mxRowPlaceholder'))}" data-role="title">
        <button class="mx-mini-btn" data-role="allm" title="${t('mxAllMinus')}">−</button>
        <button class="mx-mini-btn" data-role="allp" title="${t('mxAllPlus')}">+</button>
        <button class="mx-mini-btn" data-role="allc" title="${t('mxAllClear')}">○</button>
        <button class="mx-mini-btn" data-role="up" ${idx === 0 ? 'disabled' : ''}>↑</button>
        <button class="mx-mini-btn" data-role="dn" ${idx === rows.length - 1 ? 'disabled' : ''}>↓</button>
        <button class="mx-mini-btn danger" data-role="del">✕</button>
      `;

      top.querySelector('[data-role="title"]').addEventListener('input', (e) => {
        row.title = e.target.value; appState.matrix.enabled = true; $('chkMatrixEnabled').checked = true; requestDraw();
      });
      top.querySelector('[data-role="allm"]').addEventListener('click', () => {
        const skipM = isFirstLaneMarker();
        for (let i = 0; i < laneCount; i++) row.values[i] = (skipM && i === 0) ? '' : '-';
        appState.matrix.enabled = true; HistoryManager.push(appState); syncAnnotateUI(); requestDraw();
      });
      top.querySelector('[data-role="allp"]').addEventListener('click', () => {
        const skipM = isFirstLaneMarker();
        for (let i = 0; i < laneCount; i++) row.values[i] = (skipM && i === 0) ? '' : '+';
        appState.matrix.enabled = true; HistoryManager.push(appState); syncAnnotateUI(); requestDraw();
      });
      top.querySelector('[data-role="allc"]').addEventListener('click', () => {
        for (let i = 0; i < laneCount; i++) row.values[i] = '';
        HistoryManager.push(appState); renderMatrixList(); requestDraw();
      });
      top.querySelector('[data-role="up"]').addEventListener('click', () => {
        if (idx > 0) { [rows[idx - 1], rows[idx]] = [rows[idx], rows[idx - 1]]; HistoryManager.push(appState); renderMatrixList(); requestDraw(); }
      });
      top.querySelector('[data-role="dn"]').addEventListener('click', () => {
        if (idx < rows.length - 1) { [rows[idx + 1], rows[idx]] = [rows[idx], rows[idx + 1]]; HistoryManager.push(appState); renderMatrixList(); requestDraw(); }
      });
      top.querySelector('[data-role="del"]').addEventListener('click', () => {
        rows.splice(idx, 1);
        if (!rows.length) appState.matrix.enabled = false;
        HistoryManager.push(appState); syncAnnotateUI(); requestDraw();
      });

      const cellsWrap = document.createElement('div');
      cellsWrap.className = 'mx-cells';
      for (let i = 0; i < laneCount; i++) {
        const raw = String(row.values[i] ?? '').trim();
        const btn = document.createElement('button');
        const cls = raw === '+' ? 'val-plus' : (raw === '-' ? 'val-minus' : (raw === '' ? 'val-empty' : 'val-custom'));
        btn.className = 'mx-cell ' + cls;
        const laneTag = (appState.lanes.labels[i] && appState.lanes.labels[i].length <= 3) ? appState.lanes.labels[i] : String(i + 1);
        const disp = raw === '-' ? '−' : (raw === '' ? '·' : raw);
        btn.innerHTML = `<span class="mx-cell-idx">${escapeAttr(laneTag)}</span><span>${escapeAttr(disp)}</span>`;
        btn.title = `#${i + 1} (${laneTag}): ${raw || 'blank'}`;

        btn.addEventListener('click', (e) => {
          if (e.shiftKey) {
            const custom = prompt(t('mxCustomPrompt'), raw);
            if (custom !== null) {
              row.values[i] = custom.trim();
              appState.matrix.enabled = true; HistoryManager.push(appState); syncAnnotateUI(); requestDraw();
            }
            return;
          }
          row.values[i] = cycleMatrixCell(raw);
          appState.matrix.enabled = true;
          $('chkMatrixEnabled').checked = true;
          HistoryManager.push(appState);
          renderMatrixList();
          requestDraw();
        });
        btn.addEventListener('contextmenu', (e) => {
          e.preventDefault();
          const custom = prompt(t('mxCustomPrompt'), raw);
          if (custom !== null) {
            row.values[i] = custom.trim();
            appState.matrix.enabled = true;
            $('chkMatrixEnabled').checked = true;
            HistoryManager.push(appState);
            renderMatrixList();
            requestDraw();
          }
        });
        cellsWrap.appendChild(btn);
      }

      card.appendChild(top);
      card.appendChild(cellsWrap);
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
      const div = document.createElement('div');
      div.className = 'list-row';
      div.innerHTML = `
        <input type="number" min="1" max="${appState.lanes.count}" value="${br.startLane + 1}" style="width:42px" data-role="s">
        <span>–</span>
        <input type="number" min="1" max="${appState.lanes.count}" value="${br.endLane + 1}" style="width:42px" data-role="e">
        <input type="text" value="${escapeAttr(br.label)}" placeholder="Group" style="flex:1" data-role="lbl">
        <button class="btn btn-sm btn-danger" style="padding:0 6px" data-role="del">✕</button>
      `;
      div.querySelector('[data-role="s"]').addEventListener('input', (e) => { br.startLane = Math.max(0, (parseInt(e.target.value) || 1) - 1); requestDraw(); });
      div.querySelector('[data-role="e"]').addEventListener('input', (e) => { br.endLane = Math.max(0, (parseInt(e.target.value) || 1) - 1); requestDraw(); });
      div.querySelector('[data-role="lbl"]').addEventListener('input', (e) => { br.label = e.target.value; requestDraw(); });
      div.querySelector('[data-role="del"]').addEventListener('click', () => {
        appState.brackets.splice(idx, 1); HistoryManager.push(appState); renderBracketList(); requestDraw();
      });
      wrap.appendChild(div);
    });
  }

  function renderMarkerEditor() {
    const tabsWrap = $('markerTabs'), edWrap = $('markerEditor');
    tabsWrap.innerHTML = ''; edWrap.innerHTML = '';
    if (!appState.markers.length) {
      edWrap.innerHTML = `<div class="section-note">${t('markerEmptyHint')}</div>`;
      return;
    }
    if (!appState.markers.some(m => m.id === uiState.activeMarkerId)) uiState.activeMarkerId = appState.markers[0].id;

    appState.markers.forEach((mk, idx) => {
      const b = document.createElement('button');
      b.className = 'btn btn-sm' + (mk.id === uiState.activeMarkerId ? ' active' : '');
      b.textContent = `#${idx + 1} ${mk.side === 'right' ? t('sideRight') : t('sideLeft')} (${mk.unit || 'Marker'})`;
      b.addEventListener('click', () => { uiState.activeMarkerId = mk.id; renderMarkerEditor(); });
      tabsWrap.appendChild(b);
    });

    const mk = appState.markers.find(m => m.id === uiState.activeMarkerId);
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
      appState.markers = appState.markers.filter(m => m.id !== mk.id);
      uiState.activeMarkerId = appState.markers[0]?.id || null;
      HistoryManager.push(appState); renderMarkerEditor(); renderAnalysisPanels(); requestDraw();
    });
    $('mkSideL').addEventListener('click', () => { mk.side = 'left'; HistoryManager.push(appState); renderMarkerEditor(); requestDraw(); });
    $('mkSideR').addEventListener('click', () => { mk.side = 'right'; HistoryManager.push(appState); renderMarkerEditor(); requestDraw(); });
    $('mkUnitInp').addEventListener('input', (e) => { mk.unit = e.target.value; renderAnalysisPanels(); requestDraw(); });
    $('mkShowUnit').addEventListener('change', (e) => { mk.showUnitHeader = e.target.checked; requestDraw(); });
    $('mkFontSz').addEventListener('input', (e) => { mk.fontSize = Math.max(8, parseInt(e.target.value) || 13); requestDraw(); });
    $('mkColor').addEventListener('input', (e) => { mk.color = e.target.value; requestDraw(); });

    const bl = $('mkBandsList');
    mk.bands.forEach((b, bi) => {
      const row = document.createElement('div');
      row.className = 'list-row';
      row.innerHTML = `
        <input type="text" value="${escapeAttr(b.label)}" style="width:68px" data-r="lbl">
        <input type="range" min="0.01" max="0.99" step="0.002" value="${b.y}" style="flex:1" data-r="y">
        <span style="font-family:var(--font-mono);font-size:10px;width:32px;text-align:right">${Math.round(b.y * 100)}%</span>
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
        row.querySelector('span').textContent = Math.round(b.y * 100) + '%';
        uiState.activeDragGuideY = b.y;
        renderAnalysisPanels(); requestDraw();
      });
      ySl.addEventListener('change', () => { uiState.activeDragGuideY = null; HistoryManager.push(appState); requestDraw(); });
      row.querySelector('[data-r="del"]').addEventListener('click', () => {
        mk.bands.splice(bi, 1); HistoryManager.push(appState); renderMarkerEditor(); renderAnalysisPanels(); requestDraw();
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

  function renderAnalysisPanels() {
    const cal = GelAnalysis.getCalibration(appState.markers);
    $('mwR2Badge').textContent = cal ? `R² = ${cal.r2.toFixed(4)} (${cal.unit || 'unit'})` : t('uncalibrated');
    for (const m of appState.analysis.measurements) {
      const est = GelAnalysis.estimateSize(m.y, appState.markers);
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

    const rois = appState.analysis.rois || [];
    GelAnalysis.drawProfileChart($('profileCanvas'), rois, uiState.selectedRoiId);
    const densWrap = $('densTableWrap');
    if (!rois.length) {
      densWrap.innerHTML = `<div class="section-note" style="margin:0">${t('noRois')}</div>`;
    } else {
      let html = `<table class="data-table"><thead><tr><th>Band</th><th>Net IntDen</th><th>Rel.</th><th></th></tr></thead><tbody>`;
      rois.forEach((r, i) => {
        const isRef = r.id === appState.analysis.refRoiId;
        html += `<tr style="cursor:pointer;${r.id === uiState.selectedRoiId ? 'background:var(--accent-soft)' : ''}" data-rsel="${r.id}">
          <td>${escapeAttr(r.label || ('#' + (i + 1)))}${isRef ? ' ★' : ''}</td>
          <td>${(r.netIntDen || 0).toFixed(1)}</td>
          <td style="font-weight:700;color:var(--accent)">${(r.relative || 0).toFixed(2)}</td>
          <td style="white-space:nowrap">
            <button class="btn btn-sm" style="height:20px;padding:0 4px" title="${t('setRef')}" data-rref="${r.id}">★</button>
            <button class="btn btn-sm btn-danger" style="height:20px;padding:0 5px" data-rdel="${r.id}">✕</button>
          </td></tr>`;
      });
      densWrap.innerHTML = html + `</tbody></table>`;
      densWrap.querySelectorAll('[data-rsel]').forEach(tr => tr.addEventListener('click', () => { uiState.selectedRoiId = tr.dataset.rsel; renderAnalysisPanels(); requestDraw(); }));
      densWrap.querySelectorAll('[data-rref]').forEach(btn => btn.addEventListener('click', (e) => {
        e.stopPropagation(); appState.analysis.refRoiId = btn.dataset.rref; GelAnalysis.recomputeAllRois(appState.analysis); renderAnalysisPanels(); requestDraw();
      }));
      densWrap.querySelectorAll('[data-rdel]').forEach(btn => btn.addEventListener('click', (e) => {
        e.stopPropagation(); appState.analysis.rois = appState.analysis.rois.filter(r => r.id !== btn.dataset.rdel);
        GelAnalysis.recomputeAllRois(appState.analysis); HistoryManager.push(appState); renderAnalysisPanels(); requestDraw();
      }));
    }
  }

  function syncAllUI() {
    syncAdjustUI();
    syncChannelsUI();
    syncAnnotateUI();
    renderAnalysisPanels();
  }

  // --- Hit Testing ---
  function hitTestCanvas(fx, fy) {
    if (!currentLayout) return null;
    const { block, gelX, gelY, gelW, gelH } = currentLayout;
    const tol = 10 / uiState.zoom;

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
    if (uiState.tool === 'lane' && (appState.lanes.enabled || appState.matrix.enabled)) {
      const laneXs = getLanePositions(appState.lanes);
      for (let i = 0; i < laneXs.length; i++) {
        const lx = gelX + p0.rx + laneXs[i] * p0.rw;
        if (Math.abs(fx - lx) <= tol * 1.2 && fy >= gelY - 24 && fy <= gelY + p0.ry + p0.rh) return { kind: 'laneHandle', index: i };
      }
    }

    // Direct canvas click-to-toggle on Treatment Matrix cells!
    if ((uiState.tool === 'select' || uiState.tool === 'lane') && currentLayout.matrixHitBoxes) {
      for (const box of currentLayout.matrixHitBoxes) {
        if (fx >= box.x && fx <= box.x + box.w && fy >= box.y && fy <= box.y + box.h) {
          return { kind: 'matrixCell', rowIdx: box.rowIdx, laneIdx: box.laneIdx };
        }
      }
    }

    if (uiState.tool === 'select' || uiState.tool === 'marker') {
      const markerPanels = block.mode === 'vertical' ? block.rects : [p0];
      for (const mk of appState.markers) {
        const isRight = mk.side === 'right';
        const edgeX = isRight ? gelX + gelW : gelX;
        const xMin = isRight ? edgeX - 8 : edgeX - 110;
        const xMax = isRight ? edgeX + 110 : edgeX + 8;
        if (fx >= xMin && fx <= xMax) {
          for (const mp of markerPanels) {
            for (const b of mk.bands) {
              const by = gelY + mp.ry + b.y * mp.rh;
              if (Math.abs(fy - by) <= Math.max(9, tol)) return { kind: 'markerBand', marker: mk, band: b, panel: mp };
            }
          }
        }
      }
    }

    if (uiState.tool === 'select' || uiState.tool === 'dens') {
      for (let i = appState.analysis.rois.length - 1; i >= 0; i--) {
        const r = appState.analysis.rois[i];
        const rx = gelX + p0.rx + r.x * p0.rw, ry = gelY + p0.ry + r.y * p0.rh;
        if (fx >= rx && fx <= rx + r.w * p0.rw && fy >= ry && fy <= ry + r.h * p0.rh) return { kind: 'roiMove', roi: r };
      }
    }

    if (uiState.tool === 'select') {
      for (let i = appState.annotations.length - 1; i >= 0; i--) {
        const an = appState.annotations[i];
        const x1 = gelX + an.x * gelW, y1 = gelY + an.y * gelH;
        const x2 = gelX + (an.x2 ?? an.x) * gelW, y2 = gelY + (an.y2 ?? an.y) * gelH;
        if (an.type === 'arrow' || an.type === 'rect' || an.type === 'pointer') {
          const y2eff = an.type === 'pointer' ? y1 : y2;
          if (Math.hypot(fx - x1, fy - y1) <= tol * 1.2) return { kind: 'annoEnd1', anno: an };
          if (Math.hypot(fx - x2, fy - y2eff) <= tol * 1.2) return { kind: 'annoEnd2', anno: an };
          const onRightPtr = an.type === 'pointer' && x2 >= x1;
          const onLeftPtr = an.type === 'pointer' && x2 < x1;
          const bx0 = Math.min(x1, x2) - tol - (onLeftPtr ? 120 : 0);
          const bx1 = Math.max(x1, x2) + tol + (onRightPtr ? 120 : 0);
          const by0 = Math.min(y1, y2eff) - tol, by1 = Math.max(y1, y2eff) + tol;
          if (fx >= bx0 && fx <= bx1 && fy >= by0 && fy <= by1) return { kind: 'annoMove', anno: an };
        } else {
          if (Math.abs(fx - x1) <= 44 + tol && Math.abs(fy - y1) <= 18 + tol) return { kind: 'annoMove', anno: an };
        }
      }
    }
    return null;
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
      const est = GelAnalysis.estimateSize(pny, appState.markers);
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
      if (hit.kind === 'laneHandle') { drag = { kind: 'laneHandle', index: hit.index }; return; }
      if (hit.kind === 'matrixCell') {
        const row = appState.matrix.rows[hit.rowIdx];
        if (row) {
          if (!Array.isArray(row.values)) row.values = [];
          if (e.shiftKey) {
            const custom = prompt(t('mxCustomPrompt'), String(row.values[hit.laneIdx] ?? ''));
            if (custom !== null) row.values[hit.laneIdx] = custom.trim();
          } else {
            row.values[hit.laneIdx] = cycleMatrixCell(row.values[hit.laneIdx]);
          }
          HistoryManager.push(appState);
          renderMatrixList();
          requestDraw();
        }
        return;
      }
      if (hit.kind === 'markerBand') {
        uiState.activeMarkerId = hit.marker.id;
        uiState.activeDragGuideY = hit.band.y;
        drag = { kind: 'markerBand', marker: hit.marker, band: hit.band, panel: hit.panel };
        renderMarkerEditor(); requestDraw(); return;
      }
      if (hit.kind === 'roiMove') {
        uiState.selectedRoiId = hit.roi.id;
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
        x2: onRight ? 1.03 : -0.03, y2: ny,
        text: currentLang === 'zh' ? '目标蛋白' : 'Target',
        color: appState.layout.textColor || '#111111', strokeWidth: 1.8, fontSize: 13, bold: true
      };
      appState.annotations.push(an); uiState.selectedAnnoId = an.id;
      HistoryManager.push(appState); switchTab('annotate'); renderAnnoInspector(); setTool('select'); requestDraw(); return;
    }
    if (uiState.tool === 'triangle') {
      const an = { id: uid('an'), type: 'triangle', x: nx, y: ny, dir: 'right', color: defaultCol, strokeWidth: 2 };
      appState.annotations.push(an); uiState.selectedAnnoId = an.id;
      HistoryManager.push(appState); switchTab('annotate'); renderAnnoInspector(); requestDraw(); return;
    }
    if (uiState.tool === 'text') {
      const txt = prompt(currentLang === 'zh' ? '输入文字标签：' : 'Enter text label:', 'Label');
      if (txt && txt.trim()) {
        const an = { id: uid('an'), type: 'text', x: nx, y: ny, text: txt.trim(), color: appState.layout.textColor || '#111111', fontSize: 15, bold: true };
        appState.annotations.push(an); uiState.selectedAnnoId = an.id;
        HistoryManager.push(appState); switchTab('annotate'); renderAnnoInspector(); requestDraw();
      }
      return;
    }
    if (uiState.tool === 'dens') {
      const roi = {
        id: uid('roi'), label: `B${appState.analysis.rois.length + 1}`,
        x: Math.max(0, Math.min(0.98, pnx)), y: Math.max(0, Math.min(0.98, pny)),
        w: 0.02, h: 0.02, netIntDen: 0, relative: 1
      };
      appState.analysis.rois.push(roi); uiState.selectedRoiId = roi.id;
      drag = { kind: 'roiDraw', roi, startNX: roi.x, startNY: roi.y };
      requestDraw(); return;
    }
    if (uiState.tool === 'select') { uiState.selectedAnnoId = null; renderAnnoInspector(); requestDraw(); }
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
      const est = GelAnalysis.estimateSize(pny, appState.markers);
      $('stEstSize').textContent = est ? `≈ ${GelAnalysis.formatSize(est.size, est.unit)}` : '';
    } else {
      $('stEstSize').textContent = '';
    }

    if (!drag) return;
    if (drag.kind === 'pan') {
      uiState.panX = drag.origPanX + (pt.sx - drag.startSX);
      uiState.panY = drag.origPanY + (pt.sy - drag.startSY);
      requestDraw(); return;
    }
    if (drag.kind === 'compareSplit') { uiState.compareSplit = Math.max(0.05, Math.min(0.95, nx)); requestDraw(); return; }
    if (drag.kind === 'markerBand') {
      const mp = drag.panel || p0;
      const my = (pt.y - (gelY + mp.ry)) / mp.rh;
      drag.band.y = +Math.max(0.01, Math.min(0.99, my)).toFixed(4);
      uiState.activeDragGuideY = drag.band.y;
      requestDraw(); return;
    }
    if (drag.kind === 'laneHandle') {
      const clampedX = Math.max(0.02, Math.min(0.98, pnx));
      const l = appState.lanes;
      if (drag.index === 0 && !l.customX) l.startX = Math.min(l.endX - 0.05, clampedX);
      else if (drag.index === l.count - 1 && !l.customX) l.endX = Math.max(l.startX + 0.05, clampedX);
      else { if (!l.customX) l.customX = getLanePositions(l).slice(); l.customX[drag.index] = clampedX; }
      requestDraw(); return;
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
      c.x = x0; c.y = y0; c.w = x1 - x0; c.h = y1 - y0;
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
      drag.roi.w = Math.max(0.015, x1 - x0); drag.roi.h = Math.max(0.015, y1 - y0);
      requestDraw(); return;
    }
    if (drag.kind === 'roiMove') {
      drag.roi.x = Math.max(0, Math.min(1 - drag.roi.w, drag.origX + (pnx - drag.startNX)));
      drag.roi.y = Math.max(0, Math.min(1 - drag.roi.h, drag.origY + (pny - drag.startNY)));
      requestDraw(); return;
    }
  });

  mainCanvas.addEventListener('pointerup', () => {
    if (!drag) return;
    const ended = drag;
    drag = null;
    uiState.activeDragGuideY = null;
    if (ended.kind === 'markerBand') { renderMarkerEditor(); renderAnalysisPanels(); HistoryManager.push(appState); }
    else if (['laneHandle', 'annoMove', 'annoEnd1', 'annoEnd2'].includes(ended.kind)) {
      HistoryManager.push(appState);
      if (ended.isNew) setTool('select');
    } else if (ended.kind === 'roiDraw' || ended.kind === 'roiMove') {
      GelAnalysis.recomputeAllRois(appState.analysis);
      renderAnalysisPanels(); HistoryManager.push(appState);
    }
    requestDraw();
  });

  mainCanvas.addEventListener('dblclick', (e) => {
    if (!currentLayout) return;
    const pt = screenToFigure(e.clientX, e.clientY);
    const hit = hitTestCanvas(pt.x, pt.y);
    if (hit && hit.anno && (hit.anno.type === 'text' || hit.anno.type === 'pointer')) {
      const next = prompt(t('textContent'), hit.anno.text || '');
      if (next !== null) { hit.anno.text = next; HistoryManager.push(appState); renderAnnoInspector(); requestDraw(); }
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

    // Undo / Redo / Zoom / Compare
    $('btnUndo').addEventListener('click', () => { const prev = HistoryManager.undo(); if (prev) { appState = prev; syncAllUI(); reprocessAndDraw(true); } });
    $('btnRedo').addEventListener('click', () => { const next = HistoryManager.redo(); if (next) { appState = next; syncAllUI(); reprocessAndDraw(true); } });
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
    });
    $('btnTheme').addEventListener('click', () => {
      uiState.theme = uiState.theme === 'dark' ? 'light' : 'dark';
      document.documentElement.setAttribute('data-theme', uiState.theme);
      drawHistogram();
    });

    // Tools & Tabs
    document.querySelectorAll('#toolRail .tool-btn').forEach(btn => btn.addEventListener('click', () => setTool(btn.dataset.tool)));
    document.querySelectorAll('.inspector-tabs .tab-btn').forEach(btn => btn.addEventListener('click', () => switchTab(btn.dataset.tab)));
    $('btnBannerApply').addEventListener('click', () => {
      if (uiState.tool === 'crop' && uiState.tempCrop) {
        appState.adjust.crop = { ...uiState.tempCrop }; uiState.tempCrop = null;
        HistoryManager.push(appState); setTool('select'); reprocessAndDraw(true); fitView();
      }
    });
    $('btnBannerCancel').addEventListener('click', () => { setTool('select'); fitView(); });

    // --- ADJUST CONTROLS ---
    document.querySelectorAll('#presetGrid .preset-chip').forEach(btn => btn.addEventListener('click', () => applyPresetToState(btn.dataset.preset, true)));

    const bindSlider = (id, key, isFloat = false) => {
      const el = $(id);
      el.addEventListener('input', () => {
        appState.adjust[key] = isFloat ? parseFloat(el.value) : parseInt(el.value);
        if (key === 'black' && appState.adjust.black >= appState.adjust.white) appState.adjust.white = Math.min(100, appState.adjust.black + 1);
        if (key === 'white' && appState.adjust.white <= appState.adjust.black) appState.adjust.black = Math.max(0, appState.adjust.white - 1);
        syncAdjustUI(); reprocessAndDraw(false);
      });
      el.addEventListener('change', () => { GelAnalysis.recomputeAllRois(appState.analysis); renderAnalysisPanels(); HistoryManager.push(appState); });
    };
    bindSlider('slBlack', 'black', true); bindSlider('slWhite', 'white', true);
    bindSlider('slGamma', 'gamma', true); bindSlider('slBrightness', 'brightness', false);
    bindSlider('slContrast', 'contrast', false); bindSlider('slBgStrength', 'bgStrength', false);
    bindSlider('slBgRadius', 'bgRadius', false); bindSlider('slRotate', 'rotateDeg', true);

    $('btnAutoLevels').addEventListener('click', () => {
      if (!ImagePipeline.getSource()) return;
      const auto = ImagePipeline.computeAutoLevels();
      appState.adjust.black = auto.black; appState.adjust.white = auto.white;
      syncAdjustUI(); reprocessAndDraw(true); HistoryManager.push(appState);
    });
    $('btnResetAdjust').addEventListener('click', () => {
      Object.assign(appState.adjust, { black: 0, white: 100, gamma: 1.0, brightness: 0, contrast: 0, invert: false, bgFlatten: false, lut: 'none', channel: 'orig', rotateDeg: 0 });
      syncAdjustUI(); reprocessAndDraw(true); HistoryManager.push(appState);
    });
    $('chkInvert').addEventListener('change', (e) => { appState.adjust.invert = e.target.checked; reprocessAndDraw(true); HistoryManager.push(appState); });
    $('selChannel').addEventListener('change', (e) => { appState.adjust.channel = e.target.value; reprocessAndDraw(true); HistoryManager.push(appState); });
    $('selLut').addEventListener('change', (e) => { appState.adjust.lut = e.target.value; reprocessAndDraw(true); HistoryManager.push(appState); });
    $('chkBgFlatten').addEventListener('change', (e) => { appState.adjust.bgFlatten = e.target.checked; reprocessAndDraw(true); HistoryManager.push(appState); });
    $('chkGrid').addEventListener('change', (e) => { uiState.showGrid = e.target.checked; requestDraw(); });

    $('btnRotCCW').addEventListener('click', () => { appState.adjust.rotate90 = (appState.adjust.rotate90 - 90 + 360) % 360; reprocessAndDraw(true); HistoryManager.push(appState); fitView(); });
    $('btnRotCW').addEventListener('click', () => { appState.adjust.rotate90 = (appState.adjust.rotate90 + 90) % 360; reprocessAndDraw(true); HistoryManager.push(appState); fitView(); });
    $('btnFlipH').addEventListener('click', () => { appState.adjust.flipH = !appState.adjust.flipH; reprocessAndDraw(true); HistoryManager.push(appState); });
    $('btnFlipV').addEventListener('click', () => { appState.adjust.flipV = !appState.adjust.flipV; reprocessAndDraw(true); HistoryManager.push(appState); });
    $('btnEnterCrop').addEventListener('click', () => setTool('crop'));
    $('btnResetCrop').addEventListener('click', () => { appState.adjust.crop = { x: 0, y: 0, w: 1, h: 1 }; reprocessAndDraw(true); HistoryManager.push(appState); fitView(); });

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

    // --- MULTI-CHANNEL CONTROLS ---
    $('chkMcEnabled').addEventListener('change', (e) => {
      appState.multichannel.enabled = e.target.checked;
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
      syncChannelsUI(); reprocessAndDraw(true); HistoryManager.push(appState); fitView();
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
    $('txtLaneNames').addEventListener('input', (e) => {
      const parts = e.target.value.split(/[,;\t\n]+/).map(s => s.trim());
      if (parts.length && parts.some(Boolean)) {
        appState.lanes.labels = parts;
        appState.lanes.count = Math.max(1, Math.min(32, parts.length));
        appState.lanes.customX = null;
        $('numLaneCount').value = appState.lanes.count;
        appState.lanes.enabled = true; $('chkLanesEnabled').checked = true; $('lanesControls').style.display = 'block';
        renderMatrixList();
      }
      requestDraw();
    });
    $('btnResetLanePos').addEventListener('click', () => { appState.lanes.customX = null; appState.lanes.startX = 0.08; appState.lanes.endX = 0.92; HistoryManager.push(appState); requestDraw(); });
    document.querySelectorAll('#laneAngleSeg .seg-btn').forEach(btn => btn.addEventListener('click', () => {
      appState.lanes.angle = parseInt(btn.dataset.angle); syncAnnotateUI(); HistoryManager.push(appState); requestDraw();
    }));
    $('slLaneFont').addEventListener('input', (e) => { appState.lanes.fontSize = parseInt(e.target.value); $('valLaneFont').textContent = appState.lanes.fontSize + 'px'; requestDraw(); });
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
        title: `Treatment ${appState.matrix.rows.length + 1}`,
        values: Array.from({ length: appState.lanes.count }, (_, i) => (skipM && i === 0) ? '' : '-')
      });
      syncAnnotateUI(); HistoryManager.push(appState); requestDraw();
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
        { id: uid('mx'), title: 'Drug A', values: rowA },
        { id: uid('mx'), title: 'Drug B', values: rowB }
      ];
      syncAnnotateUI(); HistoryManager.push(appState); requestDraw();
    });
    $('btnMxTplDose').addEventListener('click', () => {
      const n = Math.max(1, appState.lanes.count);
      const skipM = isFirstLaneMarker();
      const start = skipM ? 1 : 0;
      const doses = ['0', '1', '5', '10', '20', '50', '100', '200'];
      const r1 = [], r2 = [];
      for (let i = 0; i < n; i++) {
        if (i < start) { r1.push(''); r2.push(''); }
        else {
          const k = i - start;
          r1.push(k === 0 ? '-' : '+');
          r2.push(k === 0 ? '' : (doses[k] || String(k * 10)));
        }
      }
      appState.matrix.enabled = true;
      appState.matrix.rows = [
        { id: uid('mx'), title: 'Drug', values: r1 },
        { id: uid('mx'), title: 'Conc (μM)', values: r2 }
      ];
      syncAnnotateUI(); HistoryManager.push(appState); requestDraw();
    });
    $('btnMxClearM').addEventListener('click', () => {
      for (const r of appState.matrix.rows) {
        if (Array.isArray(r.values) && r.values.length > 0) r.values[0] = '';
      }
      HistoryManager.push(appState); renderMatrixList(); requestDraw();
    });
    $('slMxFont').addEventListener('input', (e) => { appState.matrix.fontSize = parseInt(e.target.value) || 13; $('valMxFont').textContent = appState.matrix.fontSize + 'px'; requestDraw(); });
    $('slMxRowH').addEventListener('input', (e) => { appState.matrix.rowHeight = parseInt(e.target.value) || 22; $('valMxRowH').textContent = appState.matrix.rowHeight + 'px'; requestDraw(); });
    $('chkMxDivider').addEventListener('change', (e) => { appState.matrix.showDivider = e.target.checked; HistoryManager.push(appState); requestDraw(); });
    $('chkMxRowLines').addEventListener('change', (e) => { appState.matrix.showRowLines = e.target.checked; HistoryManager.push(appState); requestDraw(); });
    $('selMxAlign').addEventListener('change', (e) => { appState.matrix.titleAlign = e.target.value; HistoryManager.push(appState); requestDraw(); });
    $('btnAddBracket').addEventListener('click', () => {
      appState.lanes.enabled = true;
      appState.brackets.push({ id: uid('br'), startLane: 0, endLane: Math.min(appState.lanes.count - 1, 2), label: 'Group ' + (appState.brackets.length + 1), rowLevel: 0, color: appState.layout.textColor || '#111111', fontSize: 12 });
      syncAnnotateUI(); HistoryManager.push(appState); requestDraw();
    });
    $('btnAddMarker').addEventListener('click', () => {
      const isLeftTaken = appState.markers.some(m => m.side === 'left');
      const p = LADDER_PRESETS['DL2000'];
      const logMax = Math.log10(Math.max(...p.bands)), logMin = Math.log10(Math.min(...p.bands));
      const mk = {
        id: uid('mk'), side: isLeftTaken ? 'right' : 'left', unit: p.unit, presetName: 'DL2000',
        fontSize: 13, tickLength: 7, color: appState.layout.textColor || '#111111', showUnitHeader: true,
        bands: p.bands.map(v => ({ id: uid('mb'), value: v, label: String(v), y: +(0.15 + ((logMax - Math.log10(v)) / (logMax - logMin)) * 0.70).toFixed(4) }))
      };
      appState.markers.push(mk); uiState.activeMarkerId = mk.id;
      syncAnnotateUI(); renderAnalysisPanels(); HistoryManager.push(appState); requestDraw();
    });
    $('btnClearAnno').addEventListener('click', () => {
      appState.annotations = []; uiState.selectedAnnoId = null; renderAnnoInspector(); HistoryManager.push(appState); requestDraw();
    });

    // --- ANALYZE CONTROLS ---
    $('btnToggleMeasureBand').addEventListener('click', () => {
      if (uiState.tool === 'measureBand') setTool('select');
      else { if (!GelAnalysis.getCalibration(appState.markers)) { toast(t('needMarkerToast'), 3200); return; } setTool('measureBand'); }
    });
    $('btnClearMeasures').addEventListener('click', () => { appState.analysis.measurements = []; renderAnalysisPanels(); requestDraw(); });
    $('btnCloneRoi').addEventListener('click', () => {
      const rois = appState.analysis.rois;
      if (!rois.length) return;
      const src = rois.find(r => r.id === uiState.selectedRoiId) || rois[rois.length - 1];
      const stepX = appState.lanes.enabled && appState.lanes.count > 1 ? (appState.lanes.endX - appState.lanes.startX) / (appState.lanes.count - 1) : src.w + 0.03;
      const next = { id: uid('roi'), label: `B${rois.length + 1}`, x: Math.min(1 - src.w, src.x + stepX), y: src.y, w: src.w, h: src.h, netIntDen: 0, relative: 1 };
      rois.push(next); uiState.selectedRoiId = next.id;
      GelAnalysis.recomputeAllRois(appState.analysis); renderAnalysisPanels(); HistoryManager.push(appState); requestDraw();
    });
    $('btnCopyCsv').addEventListener('click', async () => { if (!appState.analysis.rois.length) return; await copyTextSafe(GelAnalysis.roisToCsv(appState.analysis.rois)); toast(t('copiedCsvToast')); });
    $('btnClearRois').addEventListener('click', () => { appState.analysis.rois = []; appState.analysis.refRoiId = null; uiState.selectedRoiId = null; renderAnalysisPanels(); HistoryManager.push(appState); requestDraw(); });

    // Keyboard Shortcuts
    window.addEventListener('keydown', (e) => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;
      if (e.code === 'Space') { spaceDown = true; $('canvasStage').style.cursor = 'grab'; return; }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) $('btnRedo').click(); else $('btnUndo').click(); return; }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); $('btnRedo').click(); return; }
      if (e.key === 'Escape') { $('exportModal').classList.remove('open'); if (uiState.tool !== 'select') { setTool('select'); fitView(); } return; }
      if (e.key === 'Enter' && uiState.tool === 'crop') { $('btnBannerApply').click(); return; }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (uiState.selectedAnnoId) {
          appState.annotations = appState.annotations.filter(a => a.id !== uiState.selectedAnnoId);
          uiState.selectedAnnoId = null; renderAnnoInspector(); HistoryManager.push(appState); requestDraw();
        } else if (uiState.selectedRoiId && uiState.tool === 'dens') {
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
  resizeViewportCanvas();
})();
