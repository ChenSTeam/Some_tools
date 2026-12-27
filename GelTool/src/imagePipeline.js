// Non-Destructive Scientific Image Processing & Multi-Channel Fluorescence Engine
// 非破坏性科学图像处理与多通道荧光融合引擎（保留原始位深、背景均一化、色阶/LUT 与多通道拼图）

const ImagePipeline = (() => {
  function makeLut(stops) {
    const lut = new Uint8Array(256 * 3);
    for (let i = 0; i < 256; i++) {
      const t = i / 255;
      let s0 = stops[0], s1 = stops[stops.length - 1];
      for (let k = 0; k < stops.length - 1; k++) {
        if (t >= stops[k][0] && t <= stops[k + 1][0]) { s0 = stops[k]; s1 = stops[k + 1]; break; }
      }
      const f = (t - s0[0]) / Math.max(1e-6, s1[0] - s0[0]);
      lut[i * 3]     = Math.round(s0[1] + (s1[1] - s0[1]) * f);
      lut[i * 3 + 1] = Math.round(s0[2] + (s1[2] - s0[2]) * f);
      lut[i * 3 + 2] = Math.round(s0[3] + (s1[3] - s0[3]) * f);
    }
    return lut;
  }

  const LUTS = {
    none: null,
    green:  makeLut([[0, 0,0,0], [0.45, 0,145,45], [0.85, 65,255,115], [1, 225,255,235]]),
    orange: makeLut([[0, 0,0,0], [0.45, 190,65,10], [0.85, 255,165,40], [1, 255,245,210]]),
    red:    makeLut([[0, 0,0,0], [0.5, 200,18,25], [0.88, 255,95,80], [1, 255,230,225]]),
    cyan:   makeLut([[0, 0,0,0], [0.5, 0,175,215], [0.88, 95,245,255], [1, 230,255,255]]),
    blue:   makeLut([[0, 0,0,0], [0.5, 25,95,235], [0.88, 120,185,255], [1, 235,245,255]]),
    fire:   makeLut([[0, 0,0,0], [0.22, 48,10,115], [0.48, 185,28,85], [0.74, 248,135,15], [0.92, 255,235,95], [1, 255,255,255]])
  };

  function hexToRgb(hex) {
    const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex || '#ffffff');
    if (!m) return [255, 255, 255];
    return [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)];
  }

  let source = null;
  let bgCache = { key: '', r: null, g: null, b: null };
  let histogram = new Uint32Array(256);

  // Multi-channel source store: Map<chId, imgObj>
  const channelSources = new Map();
  let mcPanels = []; // [{ id, title, color, canvas, isMerge }]

  // Marker Reference Photo store: Map<key ('main' | wbPanelId), { img, rawCanvas }>
  const markerRefSources = new Map();
  let mainMarkerRefCanvas = null;

  // WB Multi-Blot Stack store: Map<panelId, { img, rawCanvas, bgCache }>
  const wbSources = new Map();
  let wbPanels = []; // [{ id, title, canvas, rawCanvas, rotatedCanvas, markerRefCanvas, markers, markerRef }]

  const tonedCanvas = document.createElement('canvas');
  const rawCanvas = document.createElement('canvas');
  const rotatedCanvas = document.createElement('canvas');
  const croppedCanvas = document.createElement('canvas');
  const rawCroppedCanvas = document.createElement('canvas');

  let processedGray = null;
  let processedGrayW = 0, processedGrayH = 0;
  let rawGray = null;
  let rawGrayW = 0, rawGrayH = 0;

  function renderFloatToCanvas(imgObj, targetCanvas, autoNormalize = false) {
    const c = targetCanvas || document.createElement('canvas');
    c.width = imgObj.width;
    c.height = imgObj.height;
    const ctx = c.getContext('2d');
    const id = ctx.createImageData(imgObj.width, imgObj.height);
    const d = id.data;
    const n = imgObj.width * imgObj.height;
    let lo = 0, invSpan = 1;
    if (autoNormalize && imgObj.bitDepth >= 16 && imgObj.maxVal > 0 && imgObj.maxVal < 0.75) {
      lo = Math.max(0, imgObj.minVal || 0);
      invSpan = 1 / Math.max(1e-5, imgObj.maxVal - lo);
    }
    for (let i = 0; i < n; i++) {
      d[i * 4]     = Math.max(0, Math.min(255, Math.round((imgObj.r[i] - lo) * invSpan * 255)));
      d[i * 4 + 1] = Math.max(0, Math.min(255, Math.round((imgObj.g[i] - lo) * invSpan * 255)));
      d[i * 4 + 2] = Math.max(0, Math.min(255, Math.round((imgObj.b[i] - lo) * invSpan * 255)));
      d[i * 4 + 3] = 255;
    }
    ctx.putImageData(id, 0, 0);
    return c;
  }

  function setSource(imgObj) {
    source = imgObj;
    bgCache = { key: '', r: null, g: null, b: null };
    processedGray = null;
    rawGray = null;
    renderFloatToCanvas(source, rawCanvas);
  }

  function getSource() { return source; }
  function clearSource() {
    source = null;
    bgCache = { key: '', r: null, g: null, b: null };
    processedGray = null;
    rawGray = null;
    mcPanels = [];
    wbPanels = [];
    mainMarkerRefCanvas = null;
    channelSources.clear();
    markerRefSources.clear();
    wbSources.clear();
    histogram.fill(0);
  }
  function getHistogram() { return histogram; }

  // Multi-channel source management
  function setChannelSource(chId, imgObj) { channelSources.set(chId, imgObj); }
  function getChannelSource(chId) { return channelSources.get(chId) || null; }
  function removeChannelSource(chId) { channelSources.delete(chId); }
  function clearChannelSources() { channelSources.clear(); mcPanels = []; }
  function getMcPanels() { return mcPanels; }

  // Marker Reference Photo store management
  function setMarkerRefSource(key, imgObj) {
    markerRefSources.set(key, { img: imgObj, rawCanvas: renderFloatToCanvas(imgObj, null, true) });
  }
  function getMarkerRefSource(key) {
    const entry = markerRefSources.get(key);
    return entry ? entry.img : null;
  }
  function removeMarkerRefSource(key) {
    markerRefSources.delete(key);
    if (key === 'main') mainMarkerRefCanvas = null;
  }
  function clearMarkerRefSources() {
    markerRefSources.clear();
    mainMarkerRefCanvas = null;
  }
  function getMainMarkerRefCanvas() { return mainMarkerRefCanvas; }

  // WB Stack panel source management
  function setWbSource(panelId, imgObj) {
    wbSources.set(panelId, {
      img: imgObj,
      rawCanvas: renderFloatToCanvas(imgObj),
      bgCache: { key: '', r: null, g: null, b: null }
    });
  }
  function getWbSource(panelId) {
    const entry = wbSources.get(panelId);
    return entry ? entry.img : null;
  }
  function removeWbSource(panelId) {
    wbSources.delete(panelId);
    markerRefSources.delete(panelId);
  }
  function clearWbSources() {
    wbSources.clear();
    wbPanels = [];
  }
  function getWbPanels() { return wbPanels; }

  function estimateBackground(arr, w, h, radius) {
    const scale = Math.max(1, Math.floor(Math.max(w, h) / 220));
    const sw = Math.max(4, Math.floor(w / scale));
    const sh = Math.max(4, Math.floor(h / scale));
    const small = new Float32Array(sw * sh);
    for (let sy = 0; sy < sh; sy++) {
      const y0 = Math.min(h - 1, Math.floor(sy * scale));
      for (let sx = 0; sx < sw; sx++) {
        const x0 = Math.min(w - 1, Math.floor(sx * scale));
        small[sy * sw + sx] = arr[y0 * w + x0];
      }
    }
    const rad = Math.max(2, Math.round(radius / scale));
    const tmp = new Float32Array(sw * sh);
    const passH = (src, dst) => {
      for (let y = 0; y < sh; y++) {
        const row = y * sw;
        let sum = 0, cnt = 0;
        for (let x = 0; x <= Math.min(rad, sw - 1); x++) { sum += src[row + x]; cnt++; }
        for (let x = 0; x < sw; x++) {
          dst[row + x] = sum / cnt;
          if (x + rad + 1 < sw) { sum += src[row + x + rad + 1]; cnt++; }
          if (x - rad >= 0) { sum -= src[row + x - rad]; cnt--; }
        }
      }
    };
    const passV = (src, dst) => {
      for (let x = 0; x < sw; x++) {
        let sum = 0, cnt = 0;
        for (let y = 0; y <= Math.min(rad, sh - 1); y++) { sum += src[y * sw + x]; cnt++; }
        for (let y = 0; y < sh; y++) {
          dst[y * sw + x] = sum / cnt;
          if (y + rad + 1 < sh) { sum += src[(y + rad + 1) * sw + x]; cnt++; }
          if (y - rad >= 0) { sum -= src[(y - rad) * sw + x]; cnt--; }
        }
      }
    };
    passH(small, tmp); passV(tmp, small);
    passH(small, tmp); passV(tmp, small);
    let mean = 0;
    for (let i = 0; i < small.length; i++) mean += small[i];
    mean /= small.length;
    return { small, sw, sh, mean };
  }

  function sampleBilinear(bg, xn, yn) {
    const fx = Math.max(0, Math.min(bg.sw - 1.001, xn * (bg.sw - 1)));
    const fy = Math.max(0, Math.min(bg.sh - 1.001, yn * (bg.sh - 1)));
    const x0 = Math.floor(fx), y0 = Math.floor(fy);
    const tx = fx - x0, ty = fy - y0;
    const i00 = y0 * bg.sw + x0;
    const top = bg.small[i00] * (1 - tx) + bg.small[i00 + 1] * tx;
    const bot = bg.small[i00 + bg.sw] * (1 - tx) + bg.small[i00 + bg.sw + 1] * tx;
    return top * (1 - ty) + bot * ty;
  }

  function ensureBgCacheFor(srcImg, cacheObj, radius) {
    const key = `${srcImg.width}x${srcImg.height}_${radius}`;
    if (cacheObj.key === key) return;
    cacheObj.key = key;
    cacheObj.r = estimateBackground(srcImg.r, srcImg.width, srcImg.height, radius);
    if (srcImg.isGrayscale) {
      cacheObj.g = cacheObj.r; cacheObj.b = cacheObj.r;
    } else {
      cacheObj.g = estimateBackground(srcImg.g, srcImg.width, srcImg.height, radius);
      cacheObj.b = estimateBackground(srcImg.b, srcImg.width, srcImg.height, radius);
    }
  }

  function computeAutoLevels() {
    let total = 0;
    for (let i = 0; i < 256; i++) total += histogram[i];
    if (total === 0) return { black: 0, white: 100 };
    const lowCut = total * 0.002, highCut = total * 0.998;
    let acc = 0, lo = 0, hi = 255;
    for (let i = 0; i < 256; i++) { acc += histogram[i]; if (acc >= lowCut) { lo = i; break; } }
    acc = 0;
    for (let i = 0; i < 256; i++) { acc += histogram[i]; if (acc >= highCut) { hi = i; break; } }
    if (hi <= lo + 1) { lo = 0; hi = 255; }
    return { black: +(lo / 255 * 100).toFixed(1), white: +(hi / 255 * 100).toFixed(1) };
  }

  // High-precision auto-levels directly from a raw float image (handles dim 16-bit ChemiDoc/Bio-Rad TIFFs accurately!)
  function computeAutoLevelsForImage(srcImg) {
    if (!srcImg || !srcImg.r || !srcImg.r.length) return computeAutoLevels();
    const n = srcImg.r.length;
    let maxV = 0;
    const step = n > 250000 ? Math.ceil(n / 250000) : 1;
    const isGray = !!srcImg.isGrayscale;
    const sr = srcImg.r, sg = srcImg.g, sb = srcImg.b;
    for (let i = 0; i < n; i += step) {
      const lum = isGray ? sr[i] : (0.299 * sr[i] + 0.587 * sg[i] + 0.114 * sb[i]);
      if (lum > maxV) maxV = lum;
    }
    if (maxV <= 1e-6) return { black: 0, white: 100 };
    const rangeTop = maxV < 0.75 ? Math.min(1, maxV * 1.05) : 1.0;
    const bins = 1024;
    const hist = new Uint32Array(bins);
    let total = 0;
    for (let i = 0; i < n; i += step) {
      const lum = isGray ? sr[i] : (0.299 * sr[i] + 0.587 * sg[i] + 0.114 * sb[i]);
      const b = Math.max(0, Math.min(bins - 1, Math.floor((lum / rangeTop) * (bins - 1))));
      hist[b]++;
      total++;
    }
    if (total === 0) return { black: 0, white: 100 };
    const lowCut = total * 0.002, highCut = total * 0.998;
    let acc = 0, lo = 0, hi = bins - 1;
    for (let i = 0; i < bins; i++) { acc += hist[i]; if (acc >= lowCut) { lo = i; break; } }
    acc = 0;
    for (let i = 0; i < bins; i++) { acc += hist[i]; if (acc >= highCut) { hi = i; break; } }
    let blk = +(lo / (bins - 1) * rangeTop * 100).toFixed(2);
    let wht = +(hi / (bins - 1) * rangeTop * 100).toFixed(2);
    if (wht <= blk + 0.5) { blk = 0; wht = Math.max(1, +(rangeTop * 100).toFixed(1)); }
    return { black: Math.max(0, Math.min(99, blk)), white: Math.max(0.5, Math.min(100, wht)) };
  }

  function toneSourceToCanvas(srcImg, adjust, outCanvas, cacheObj, updateHist = false) {
    const w = srcImg.width, h = srcImg.height;
    if (outCanvas.width !== w || outCanvas.height !== h) {
      outCanvas.width = w; outCanvas.height = h;
    }
    const useBg = adjust.bgFlatten && adjust.bgStrength > 0;
    const bgAlpha = useBg ? adjust.bgStrength / 100 : 0;
    if (useBg) ensureBgCacheFor(srcImg, cacheObj, adjust.bgRadius || 55);

    const ch = adjust.channel || 'orig';
    const lut = LUTS[adjust.lut] || null;
    const preserveRgb = (ch === 'orig' && !lut && !srcImg.isGrayscale);

    const black = Math.max(0, Math.min(0.99, (adjust.black ?? 0) / 100));
    const white = Math.max(black + 0.005, Math.min(1, (adjust.white ?? 100) / 100));
    const invSpan = 1 / (white - black);
    const bright = (adjust.brightness || 0) / 200;
    const contr = (adjust.contrast || 0) >= 0 ? (1 + (adjust.contrast || 0) / 65) : Math.max(0.1, 1 + (adjust.contrast || 0) / 100);
    const gamma = Math.max(0.15, adjust.gamma || 1.0);
    const invGamma = 1 / gamma;
    const doGamma = Math.abs(gamma - 1.0) > 0.005;
    const invert = !!adjust.invert;

    const mapTone = (v) => {
      let x = (v - black) * invSpan;
      if (x < 0) x = 0; else if (x > 1) x = 1;
      if (doGamma) x = Math.pow(x, invGamma);
      x = (x - 0.5) * contr + 0.5 + bright;
      if (x < 0) x = 0; else if (x > 1) x = 1;
      if (invert) x = 1 - x;
      return x;
    };

    if (updateHist) histogram.fill(0);
    const ctx = outCanvas.getContext('2d');
    const imgData = ctx.createImageData(w, h);
    const out = imgData.data;
    const srcR = srcImg.r, srcG = srcImg.g, srcB = srcImg.b;

    for (let y = 0; y < h; y++) {
      const yn = y / (h - 1 || 1);
      const rowOff = y * w;
      for (let x = 0; x < w; x++) {
        const idx = rowOff + x;
        let rv = srcR[idx], gv = srcG[idx], bv = srcB[idx];
        if (useBg) {
          const xn = x / (w - 1 || 1);
          const bgr = sampleBilinear(cacheObj.r, xn, yn);
          rv = Math.max(0, Math.min(1, rv - bgAlpha * (bgr - cacheObj.r.mean)));
          if (srcImg.isGrayscale) { gv = rv; bv = rv; }
          else {
            gv = Math.max(0, Math.min(1, gv - bgAlpha * (sampleBilinear(cacheObj.g, xn, yn) - cacheObj.g.mean)));
            bv = Math.max(0, Math.min(1, bv - bgAlpha * (sampleBilinear(cacheObj.b, xn, yn) - cacheObj.b.mean)));
          }
        }
        let baseLum;
        if (ch === 'r') baseLum = rv;
        else if (ch === 'g') baseLum = gv;
        else if (ch === 'b') baseLum = bv;
        else baseLum = srcImg.isGrayscale ? rv : (0.299 * rv + 0.587 * gv + 0.114 * bv);

        if (updateHist) {
          const bin = Math.max(0, Math.min(255, (baseLum * 255) | 0));
          histogram[bin]++;
        }

        const o = idx * 4;
        if (preserveRgb) {
          out[o]     = (mapTone(rv) * 255 + 0.5) | 0;
          out[o + 1] = (mapTone(gv) * 255 + 0.5) | 0;
          out[o + 2] = (mapTone(bv) * 255 + 0.5) | 0;
          out[o + 3] = 255;
        } else {
          const u8 = (mapTone(baseLum) * 255 + 0.5) | 0;
          if (lut) {
            out[o] = lut[u8 * 3]; out[o + 1] = lut[u8 * 3 + 1]; out[o + 2] = lut[u8 * 3 + 2];
          } else {
            out[o] = u8; out[o + 1] = u8; out[o + 2] = u8;
          }
          out[o + 3] = 255;
        }
      }
    }
    ctx.putImageData(imgData, 0, 0);
  }

  function buildMarkerRefCanvas(key, adjust) {
    const entry = markerRefSources.get(key);
    if (!entry || !entry.rawCanvas) return null;
    const out = document.createElement('canvas');
    applyGeometry(entry.rawCanvas, null, out, adjust);
    return out;
  }

  function process(adjust, mcState = null, wbState = null) {
    // 1. WB Multi-Blot Stack Mode (each blot panel toned, rotated & cropped independently!)
    if (wbState && wbState.enabled && Array.isArray(wbState.panels) && wbState.panels.length > 0) {
      mcPanels = [];
      const built = [];
      const activeId = wbState.activePanelId || wbState.panels[0].id;
      let activeMatched = false;

      for (const p of wbState.panels) {
        const entry = wbSources.get(p.id);
        if (!entry) continue;
        const pAdj = p.adjust || adjust;
        const isAct = (p.id === activeId);
        const pToned = document.createElement('canvas');
        const pRot = document.createElement('canvas');
        const pCrop = document.createElement('canvas');
        const pRawCrop = document.createElement('canvas');

        toneSourceToCanvas(entry.img, pAdj, pToned, entry.bgCache, isAct);
        applyGeometry(pToned, pRot, pCrop, pAdj);
        applyGeometry(entry.rawCanvas, null, pRawCrop, pAdj);

        const mrCvs = buildMarkerRefCanvas(p.id, pAdj);

        if (isAct) {
          activeMatched = true;
          rotatedCanvas.width = pRot.width; rotatedCanvas.height = pRot.height;
          rotatedCanvas.getContext('2d').drawImage(pRot, 0, 0);
          croppedCanvas.width = pCrop.width; croppedCanvas.height = pCrop.height;
          croppedCanvas.getContext('2d').drawImage(pCrop, 0, 0);
          rawCroppedCanvas.width = pRawCrop.width; rawCroppedCanvas.height = pRawCrop.height;
          rawCroppedCanvas.getContext('2d').drawImage(pRawCrop, 0, 0);
          mainMarkerRefCanvas = mrCvs;
        }

        if (p.visible !== false) {
          built.push({
            id: p.id,
            title: p.title || '',
            canvas: pCrop,
            rawCanvas: pRawCrop,
            rotatedCanvas: pRot,
            markerRefCanvas: mrCvs,
            markers: p.markers || [],
            markerRef: p.markerRef || null
          });
        }
      }

      wbPanels = built;
      if (!activeMatched && built.length) {
        const b0 = built[0];
        rotatedCanvas.width = b0.rotatedCanvas.width; rotatedCanvas.height = b0.rotatedCanvas.height;
        rotatedCanvas.getContext('2d').drawImage(b0.rotatedCanvas, 0, 0);
        croppedCanvas.width = b0.canvas.width; croppedCanvas.height = b0.canvas.height;
        croppedCanvas.getContext('2d').drawImage(b0.canvas, 0, 0);
        rawCroppedCanvas.width = b0.rawCanvas.width; rawCroppedCanvas.height = b0.rawCanvas.height;
        rawCroppedCanvas.getContext('2d').drawImage(b0.rawCanvas, 0, 0);
        mainMarkerRefCanvas = b0.markerRefCanvas;
      }
      processedGray = null;
      rawGray = null;
      return;
    }

    wbPanels = [];
    if (!source) return;
    toneSourceToCanvas(source, adjust, tonedCanvas, bgCache, true);
    applyGeometry(tonedCanvas, rotatedCanvas, croppedCanvas, adjust);
    applyGeometry(rawCanvas, null, rawCroppedCanvas, adjust);
    mainMarkerRefCanvas = buildMarkerRefCanvas('main', adjust);

    // Multi-channel Fluorescence Composite & Panel Generation
    if (mcState && mcState.enabled && mcState.channels.length > 0) {
      buildMultiChannelPanels(mcState, adjust);
    } else {
      mcPanels = [];
    }

    processedGray = null;
    rawGray = null;
  }

  function buildMultiChannelPanels(mcState, adjust) {
    const activeChannels = mcState.channels.filter(c => c.visible && channelSources.has(c.id));
    if (!activeChannels.length) { mcPanels = []; return; }

    // Reference dimensions from first active channel (or main source)
    const firstSrc = channelSources.get(activeChannels[0].id);
    const w = firstSrc.width, h = firstSrc.height;
    const totalPx = w * h;

    const blend = mcState.blend || 'screen';
    const mergeR = new Float32Array(totalPx);
    const mergeG = new Float32Array(totalPx);
    const mergeB = new Float32Array(totalPx);
    if (blend === 'multiply') { mergeR.fill(1); mergeG.fill(1); mergeB.fill(1); }

    const resultPanels = [];

    for (const ch of activeChannels) {
      const src = channelSources.get(ch.id);
      const [cr, cg, cb] = hexToRgb(ch.color);
      const crF = cr / 255, cgF = cg / 255, cbF = cb / 255;
      const bMin = Math.max(0, Math.min(0.99, (ch.black || 0) / 100));
      const bMax = Math.max(bMin + 0.005, Math.min(1, (ch.white ?? 100) / 100));
      const invS = 1 / (bMax - bMin);
      const gain = ch.gain ?? 1.0;
      const inv = !!ch.invert;
      const ox = Math.round(ch.offsetX || 0);
      const oy = Math.round(ch.offsetY || 0);

      const chCvs = document.createElement('canvas');
      chCvs.width = w; chCvs.height = h;
      const chCtx = chCvs.getContext('2d');
      const chImgData = chCtx.createImageData(w, h);
      const out = chImgData.data;

      const scaleX = src.width / w;
      const scaleY = src.height / h;

      for (let y = 0; y < h; y++) {
        const sy = Math.round((y - oy) * scaleY);
        const rowOut = y * w;
        for (let x = 0; x < w; x++) {
          const sx = Math.round((x - ox) * scaleX);
          let val = 0;
          if (sx >= 0 && sx < src.width && sy >= 0 && sy < src.height) {
            const si = sy * src.width + sx;
            val = src.isGrayscale ? src.r[si] : (0.299 * src.r[si] + 0.587 * src.g[si] + 0.114 * src.b[si]);
          }
          let t = (val - bMin) * invS;
          if (t < 0) t = 0; else if (t > 1) t = 1;
          t = Math.min(1, t * gain);
          if (inv) t = 1 - t;

          const pr = t * crF, pg = t * cgF, pb = t * cbF;
          const idx = rowOut + x;
          out[idx * 4]     = (pr * 255 + 0.5) | 0;
          out[idx * 4 + 1] = (pg * 255 + 0.5) | 0;
          out[idx * 4 + 2] = (pb * 255 + 0.5) | 0;
          out[idx * 4 + 3] = 255;

          if (blend === 'screen') {
            // Physically additive fluorescence with soft highlight preservation
            mergeR[idx] = Math.min(1, mergeR[idx] + pr);
            mergeG[idx] = Math.min(1, mergeG[idx] + pg);
            mergeB[idx] = Math.min(1, mergeB[idx] + pb);
          } else if (blend === 'max') {
            if (pr > mergeR[idx]) mergeR[idx] = pr;
            if (pg > mergeG[idx]) mergeG[idx] = pg;
            if (pb > mergeB[idx]) mergeB[idx] = pb;
          } else {
            mergeR[idx] *= pr; mergeG[idx] *= pg; mergeB[idx] *= pb;
          }
        }
      }
      chCtx.putImageData(chImgData, 0, 0);

      if (mcState.layout !== 'merge') {
        const croppedCh = document.createElement('canvas');
        applyGeometry(chCvs, null, croppedCh, adjust);
        resultPanels.push({ id: ch.id, title: ch.name || 'Channel', color: ch.color, canvas: croppedCh, isMerge: false });
      }
    }

    // Build Merge Canvas
    const mergeRawCvs = document.createElement('canvas');
    mergeRawCvs.width = w; mergeRawCvs.height = h;
    const mCtx = mergeRawCvs.getContext('2d');
    const mData = mCtx.createImageData(w, h);
    const md = mData.data;
    for (let i = 0; i < totalPx; i++) {
      md[i * 4]     = (mergeR[i] * 255 + 0.5) | 0;
      md[i * 4 + 1] = (mergeG[i] * 255 + 0.5) | 0;
      md[i * 4 + 2] = (mergeB[i] * 255 + 0.5) | 0;
      md[i * 4 + 3] = 255;
    }
    mCtx.putImageData(mData, 0, 0);

    const mergeCropped = document.createElement('canvas');
    applyGeometry(mergeRawCvs, rotatedCanvas, mergeCropped, adjust);

    // Sync main croppedCanvas with Merge so Densitometry & status readout also work seamlessly!
    croppedCanvas.width = mergeCropped.width;
    croppedCanvas.height = mergeCropped.height;
    croppedCanvas.getContext('2d').drawImage(mergeCropped, 0, 0);

    if (mcState.layout === 'merge' || mcState.showMerge) {
      resultPanels.push({ id: 'merge', title: 'Merge', color: '#ffffff', canvas: mergeCropped, isMerge: true });
    }

    mcPanels = resultPanels;
  }

  function applyGeometry(srcCvs, outRotCvs, outCropCvs, adjust) {
    const sw = srcCvs.width, sh = srcCvs.height;
    const rot90 = ((adjust.rotate90 || 0) % 360 + 360) % 360;
    const fineRad = ((adjust.rotateDeg || 0) * Math.PI) / 180;
    const swap = (rot90 === 90 || rot90 === 270);
    const rw = swap ? sh : sw;
    const rh = swap ? sw : sh;

    const targetRot = outRotCvs || document.createElement('canvas');
    if (targetRot.width !== rw || targetRot.height !== rh) {
      targetRot.width = rw; targetRot.height = rh;
    }
    const rctx = targetRot.getContext('2d');
    rctx.save();
    rctx.fillStyle = adjust.invert ? '#ffffff' : '#000000';
    rctx.fillRect(0, 0, rw, rh);
    rctx.translate(rw / 2, rh / 2);
    rctx.rotate((rot90 * Math.PI) / 180 + fineRad);
    rctx.scale(adjust.flipH ? -1 : 1, adjust.flipV ? -1 : 1);
    rctx.imageSmoothingEnabled = true;
    rctx.imageSmoothingQuality = 'high';
    rctx.drawImage(srcCvs, -sw / 2, -sh / 2);
    rctx.restore();

    const crop = adjust.crop || { x: 0, y: 0, w: 1, h: 1 };
    const cx = Math.max(0, Math.round(crop.x * rw));
    const cy = Math.max(0, Math.round(crop.y * rh));
    const cw = Math.max(8, Math.min(rw - cx, Math.round(crop.w * rw)));
    const ch = Math.max(8, Math.min(rh - cy, Math.round(crop.h * rh)));

    if (outCropCvs.width !== cw || outCropCvs.height !== ch) {
      outCropCvs.width = cw; outCropCvs.height = ch;
    }
    const cctx = outCropCvs.getContext('2d');
    cctx.clearRect(0, 0, cw, ch);
    cctx.drawImage(targetRot, cx, cy, cw, ch, 0, 0, cw, ch);
  }

  function getProcessedGray() {
    if (processedGray && processedGrayW === croppedCanvas.width && processedGrayH === croppedCanvas.height) {
      return { data: processedGray, width: processedGrayW, height: processedGrayH };
    }
    const w = croppedCanvas.width, h = croppedCanvas.height;
    if (!w || !h) return null;
    const ctx = croppedCanvas.getContext('2d', { willReadFrequently: true });
    const d = ctx.getImageData(0, 0, w, h).data;
    processedGray = new Float32Array(w * h);
    for (let i = 0; i < w * h; i++) {
      processedGray[i] = (0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2]) / 255;
    }
    processedGrayW = w; processedGrayH = h;
    return { data: processedGray, width: w, height: h };
  }

  function getRawGray() {
    if (rawGray && rawGrayW === rawCroppedCanvas.width && rawGrayH === rawCroppedCanvas.height) {
      return { data: rawGray, width: rawGrayW, height: rawGrayH };
    }
    const w = rawCroppedCanvas.width, h = rawCroppedCanvas.height;
    if (!w || !h) return getProcessedGray();
    const ctx = rawCroppedCanvas.getContext('2d', { willReadFrequently: true });
    const d = ctx.getImageData(0, 0, w, h).data;
    rawGray = new Float32Array(w * h);
    for (let i = 0; i < w * h; i++) {
      rawGray[i] = (0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2]) / 255;
    }
    rawGrayW = w; rawGrayH = h;
    return { data: rawGray, width: w, height: h };
  }

  function sampleIntensityAt(normX, normY) {
    const pg = getProcessedGray();
    if (!pg) return null;
    const px = Math.max(0, Math.min(pg.width - 1, Math.floor(normX * pg.width)));
    const py = Math.max(0, Math.min(pg.height - 1, Math.floor(normY * pg.height)));
    return { px, py, val: pg.data[py * pg.width + px], rawMax: source ? source.rawMax : 255 };
  }

  function getCanvases() {
    return { rotatedCanvas, croppedCanvas, rawCroppedCanvas, tonedCanvas, rawCanvas };
  }

  function serializeMapImages(entries) {
    const out = {};
    for (const [id, src] of entries) {
      const c = renderFloatToCanvas(src);
      out[id] = { fileName: src.fileName, bitDepth: src.bitDepth, dataUrl: c.toDataURL('image/png') };
    }
    return out;
  }

  function serializeChannelSources() {
    return serializeMapImages(channelSources.entries());
  }

  function serializeWbSources() {
    return serializeMapImages(Array.from(wbSources.entries()).map(([id, e]) => [id, e.img]));
  }

  function serializeMarkerRefSources() {
    return serializeMapImages(Array.from(markerRefSources.entries()).map(([id, e]) => [id, e.img]));
  }

  function getWbRotatedDims(id, adjust = null) {
    const entry = wbSources.get(id);
    if (!entry || !entry.img) return null;
    const swap = adjust && ((adjust.rotate90 || 0) % 180 !== 0);
    return {
      width: swap ? entry.img.height : entry.img.width,
      height: swap ? entry.img.width : entry.img.height
    };
  }

  return {
    setSource, getSource, clearSource, getHistogram, computeAutoLevels, computeAutoLevelsForImage,
    process, getCanvases, getProcessedGray, getRawGray, sampleIntensityAt,
    setChannelSource, getChannelSource, removeChannelSource, clearChannelSources, getMcPanels,
    setMarkerRefSource, getMarkerRefSource, removeMarkerRefSource, clearMarkerRefSources, getMainMarkerRefCanvas,
    setWbSource, getWbSource, removeWbSource, clearWbSources, getWbPanels, getWbRotatedDims,
    serializeChannelSources, serializeWbSources, serializeMarkerRefSources
  };
})();
