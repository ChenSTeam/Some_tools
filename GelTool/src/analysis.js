// Scientific Analysis: Piecewise Log-Linear Band Size Estimator (bp/kDa) & Bio-Rad Style Multi-Band Densitometry
// 科学定量分析模块：分段对数线性分子量估算（含 R²）、单框多条带自动分峰（类 Bio-Rad Image Lab）与多模式背景扣除

const GelAnalysis = (() => {
  const BAND_PALETTE = (typeof SUBBAND_COLORS !== 'undefined')
    ? SUBBAND_COLORS
    : ['#14b8a6', '#3b82f6', '#f59e0b', '#ec4899', '#8b5cf6', '#22c55e', '#f97316', '#06b6d4'];

  function getCalibration(markers) {
    for (const mk of (markers || [])) {
      const valid = (mk.bands || [])
        .map(b => ({ val: parseFloat(b.value), y: b.y }))
        .filter(b => Number.isFinite(b.val) && b.val > 0 && Number.isFinite(b.y))
        .sort((a, b) => a.y - b.y);
      if (valid.length >= 2) {
        const n = valid.length;
        let sumX = 0, sumY = 0, sumXX = 0, sumXY = 0;
        for (const p of valid) {
          const ly = Math.log10(p.val);
          sumX += p.y; sumY += ly; sumXX += p.y * p.y; sumXY += p.y * ly;
        }
        const denom = n * sumXX - sumX * sumX;
        const slope = Math.abs(denom) > 1e-12 ? (n * sumXY - sumX * sumY) / denom : 0;
        const intercept = (sumY - slope * sumX) / n;
        const meanY = sumY / n;
        let ssTot = 0, ssRes = 0;
        for (const p of valid) {
          const ly = Math.log10(p.val);
          const pred = slope * p.y + intercept;
          ssTot += (ly - meanY) ** 2;
          ssRes += (ly - pred) ** 2;
        }
        const r2 = ssTot > 1e-12 ? Math.max(0, 1 - ssRes / ssTot) : 1;
        return { valid, unit: mk.unit || '', slope, intercept, r2 };
      }
    }
    return null;
  }

  function estimateSize(normY, markers) {
    const cal = getCalibration(markers);
    if (!cal) return null;
    const pts = cal.valid;
    let logVal;
    if (normY <= pts[0].y) {
      const p0 = pts[0], p1 = pts[1];
      const s = (Math.log10(p1.val) - Math.log10(p0.val)) / ((p1.y - p0.y) || 1e-5);
      logVal = Math.log10(p0.val) + s * (normY - p0.y);
    } else if (normY >= pts[pts.length - 1].y) {
      const p0 = pts[pts.length - 2], p1 = pts[pts.length - 1];
      const s = (Math.log10(p1.val) - Math.log10(p0.val)) / ((p1.y - p0.y) || 1e-5);
      logVal = Math.log10(p1.val) + s * (normY - p1.y);
    } else {
      for (let i = 0; i < pts.length - 1; i++) {
        if (normY >= pts[i].y && normY <= pts[i + 1].y) {
          const f = (normY - pts[i].y) / ((pts[i + 1].y - pts[i].y) || 1e-5);
          logVal = Math.log10(pts[i].val) * (1 - f) + Math.log10(pts[i + 1].val) * f;
          break;
        }
      }
    }
    return { size: Math.pow(10, logVal), unit: cal.unit, r2: cal.r2 };
  }

  function formatSize(size, unit) {
    if (!Number.isFinite(size)) return '—';
    let numStr;
    if (size >= 100) numStr = Math.round(size).toString();
    else if (size >= 10) numStr = size.toFixed(1);
    else numStr = size.toFixed(2);
    return unit ? `${numStr} ${unit}` : numStr;
  }

  // Ensure backward-compatible multi-group & multi-band densitometry schema
  function ensureDensState(analysis) {
    if (!analysis.densConfig) {
      analysis.densConfig = {
        source: 'raw', bgMode: 'localTB', bgPadPx: 4, polarity: 'auto',
        chartMode: 'profile', splitBands: true, peakSensitivity: 45
      };
    } else {
      if (!analysis.densConfig.source) analysis.densConfig.source = 'raw';
      if (!analysis.densConfig.bgMode) analysis.densConfig.bgMode = 'localTB';
      if (!Number.isFinite(analysis.densConfig.bgPadPx)) analysis.densConfig.bgPadPx = 4;
      if (!analysis.densConfig.polarity) analysis.densConfig.polarity = 'auto';
      if (!analysis.densConfig.chartMode) analysis.densConfig.chartMode = 'profile';
      if (analysis.densConfig.splitBands === undefined) analysis.densConfig.splitBands = true;
      if (!Number.isFinite(analysis.densConfig.peakSensitivity)) analysis.densConfig.peakSensitivity = 45;
    }
    if (!Array.isArray(analysis.groups)) analysis.groups = [];
    if (!Array.isArray(analysis.rois)) analysis.rois = [];

    if (!analysis.groups.length) {
      const defId = uid('grp');
      analysis.groups.push({
        id: defId,
        name: (typeof currentLang !== 'undefined' && currentLang === 'zh') ? '条带组 1' : 'Band Group 1',
        color: (typeof GROUP_COLORS !== 'undefined' ? GROUP_COLORS[0] : '#f59e0b'),
        isControl: false,
        refRoiId: analysis.refRoiId || null
      });
      analysis.activeGroupId = defId;
    }

    if (!analysis.groups.some(g => g.id === analysis.activeGroupId)) {
      analysis.activeGroupId = analysis.groups[0].id;
    }

    const validGroupIds = new Set(analysis.groups.map(g => g.id));
    for (const r of analysis.rois) {
      if (!r.isBg && (!r.groupId || !validGroupIds.has(r.groupId))) {
        r.groupId = analysis.groups[0].id;
      }
    }
  }

  function getGrayBuffer(cfg) {
    if (cfg && cfg.source === 'raw' && typeof ImagePipeline.getRawGray === 'function') {
      return ImagePipeline.getRawGray();
    }
    return ImagePipeline.getProcessedGray();
  }

  function sampleBoxMean(data, width, height, x0, y0, x1, y1) {
    const ax0 = Math.max(0, Math.min(width, x0));
    const ay0 = Math.max(0, Math.min(height, y0));
    const ax1 = Math.max(ax0, Math.min(width, x1));
    const ay1 = Math.max(ay0, Math.min(height, y1));
    let sum = 0, cnt = 0;
    for (let y = ay0; y < ay1; y++) {
      const row = y * width;
      for (let x = ax0; x < ax1; x++) { sum += data[row + x]; cnt++; }
    }
    return { sum, cnt, mean: cnt > 0 ? sum / cnt : 0 };
  }

  function smooth1D(arr, passes = 2) {
    const n = arr.length;
    if (n < 5) return new Float32Array(arr);
    let cur = new Float32Array(arr);
    let nxt = new Float32Array(n);
    for (let p = 0; p < passes; p++) {
      nxt[0] = (cur[0] * 2 + cur[1]) / 3;
      for (let i = 1; i < n - 1; i++) {
        nxt[i] = 0.25 * cur[i - 1] + 0.5 * cur[i] + 0.25 * cur[i + 1];
      }
      nxt[n - 1] = (cur[n - 2] + cur[n - 1] * 2) / 3;
      const tmp = cur; cur = nxt; nxt = tmp;
    }
    return cur;
  }

  // Bio-Rad Image Lab-style 1D Peak / Multi-Band Detector inside a single ROI box
  function detectSubBands(netProfile, sensitivity = 45) {
    const n = netProfile.length;
    if (n < 6) return [{ y0: 0, y1: 1, yPeak: 0.5 }];

    const sens = Math.max(5, Math.min(95, Number(sensitivity) || 45));
    const passes = n >= 40 ? 2 : 1;
    const sm = smooth1D(netProfile, passes);

    let maxV = 0;
    for (let i = 0; i < n; i++) if (sm[i] > maxV) maxV = sm[i];
    if (maxV < 1e-4) return [{ y0: 0, y1: 1, yPeak: 0.5 }];

    // Dynamic thresholds controlled by Sensitivity slider (higher = detects weaker & closer bands)
    const minPeakHeight = maxV * Math.max(0.03, 0.36 - sens * 0.0033);
    const minProminence = maxV * Math.max(0.02, 0.28 - sens * 0.0026);
    const minDist = Math.max(3, Math.round(n * Math.max(0.02, 0.075 - sens * 0.00055)));

    // 1. Collect local maxima (handling flat plateaus)
    let peaks = [];
    for (let i = 1; i < n - 1; i++) {
      const v = sm[i];
      if (v < minPeakHeight) continue;
      if (v >= sm[i - 1] && v >= sm[i + 1] && (v > sm[i - 1] || v > sm[i + 1])) {
        let j = i;
        while (j + 1 < n - 1 && sm[j + 1] === v) j++;
        if (v > sm[j + 1]) {
          peaks.push(Math.round((i + j) / 2));
        }
        i = j;
      }
    }

    if (!peaks.length) {
      let bestI = 0;
      for (let i = 1; i < n; i++) if (sm[i] > sm[bestI]) bestI = i;
      return [{ y0: 0, y1: 1, yPeak: (bestI + 0.5) / n }];
    }

    // 2. Iteratively merge weak/close peak pairs whose valley dip is shallower than minProminence
    let merged = true;
    while (merged && peaks.length > 1) {
      merged = false;
      let worstIdx = -1;
      let worstScore = Infinity;
      for (let k = 0; k < peaks.length - 1; k++) {
        const pA = peaks[k], pB = peaks[k + 1];
        let vMin = Infinity;
        for (let i = pA; i <= pB; i++) if (sm[i] < vMin) vMin = sm[i];
        const prom = Math.min(sm[pA], sm[pB]) - vMin;
        const tooClose = (pB - pA) < minDist;
        if (tooClose || prom < minProminence) {
          const score = tooClose ? -1 : prom;
          if (score < worstScore) { worstScore = score; worstIdx = k; }
        }
      }
      if (worstIdx >= 0) {
        const pA = peaks[worstIdx], pB = peaks[worstIdx + 1];
        peaks.splice(sm[pA] >= sm[pB] ? worstIdx + 1 : worstIdx, 1);
        merged = true;
      }
    }

    // Cap at 16 sub-bands per single ROI for readability
    if (peaks.length > 16) {
      peaks = peaks.slice().sort((a, b) => sm[b] - sm[a]).slice(0, 16).sort((a, b) => a - b);
    }

    // 3. Determine exact vertical [startRow, endRow] boundaries at valleys & peak feet
    const valleys = [];
    for (let k = 0; k < peaks.length - 1; k++) {
      let minI = peaks[k], minV = sm[peaks[k]];
      for (let i = peaks[k]; i <= peaks[k + 1]; i++) {
        if (sm[i] < minV) { minV = sm[i]; minI = i; }
      }
      valleys.push(minI);
    }

    const bands = [];
    for (let k = 0; k < peaks.length; k++) {
      const pk = peaks[k];
      const footThresh = sm[pk] * 0.06;
      let r0 = k === 0 ? 0 : valleys[k - 1];
      let r1 = k === peaks.length - 1 ? n - 1 : valleys[k];

      // Tighten outer foot of first band & last band (and isolated bands)
      if (k === 0) {
        let cur = pk;
        while (cur > 0 && sm[cur] > footThresh) {
          if (cur < pk - 2 && sm[cur - 1] > sm[cur] + maxV * 0.015) break;
          cur--;
        }
        r0 = Math.max(0, cur);
      }
      if (k === peaks.length - 1) {
        let cur = pk;
        while (cur < n - 1 && sm[cur] > footThresh) {
          if (cur > pk + 2 && sm[cur + 1] > sm[cur] + maxV * 0.015) break;
          cur++;
        }
        r1 = Math.min(n - 1, cur);
      }

      if (r1 <= r0) r1 = Math.min(n - 1, r0 + 1);
      bands.push({
        y0: +(r0 / n).toFixed(4),
        y1: +((r1 + 1) / n).toFixed(4),
        yPeak: +((pk + 0.5) / n).toFixed(4)
      });
    }
    return bands;
  }

  function computeRoi(roi, cfg, manualBgLookup, markers) {
    const pg = getGrayBuffer(cfg);
    if (!pg) return null;
    const { data, width, height } = pg;

    const x0 = Math.max(0, Math.min(width - 1, Math.round(roi.x * width)));
    const y0 = Math.max(0, Math.min(height - 1, Math.round(roi.y * height)));
    const x1 = Math.max(x0 + 1, Math.min(width, Math.round((roi.x + roi.w) * width)));
    const y1 = Math.max(y0 + 1, Math.min(height, Math.round((roi.y + roi.h) * height)));
    const rw = x1 - x0, rh = y1 - y0;
    const pxCount = rw * rh;

    let rawSum = 0;
    const rawProfile = new Float32Array(rh);
    for (let y = y0; y < y1; y++) {
      let rowSum = 0;
      const off = y * width;
      for (let x = x0; x < x1; x++) rowSum += data[off + x];
      rawSum += rowSum;
      rawProfile[y - y0] = rowSum / rw;
    }
    const roiMean = rawSum / pxCount;

    if (roi.isBg) {
      return {
        pxCount, rawMean: roiMean, rawIntDen: rawSum, bgMean: roiMean, bgTotal: rawSum,
        netIntDen: 0, darkBand: false, rawProfile, bgProfile: new Float32Array(rh).fill(roiMean),
        netProfile: new Float32Array(rh), sigProfile: rawProfile, sigBgProfile: new Float32Array(rh).fill(roiMean),
        bgRects: [], bgFallback: false, bands: []
      };
    }

    const bgMode = (cfg && cfg.bgMode) || 'localTB';
    const pad = Math.max(1, Math.min(24, Math.round((cfg && cfg.bgPadPx) || 4)));
    const bgProfile = new Float32Array(rh);
    const bgRects = [];
    let bgMean = 0;
    let bgFallback = false;

    const computeLocalTB = () => {
      let s = 0, c = 0;
      if (y0 > 0) {
        const ty0 = Math.max(0, y0 - pad);
        const r = sampleBoxMean(data, width, height, x0, ty0, x1, y0);
        s += r.sum; c += r.cnt;
        bgRects.push({ x: x0 / width, y: ty0 / height, w: rw / width, h: (y0 - ty0) / height });
      }
      if (y1 < height) {
        const by1 = Math.min(height, y1 + pad);
        const r = sampleBoxMean(data, width, height, x0, y1, x1, by1);
        s += r.sum; c += r.cnt;
        bgRects.push({ x: x0 / width, y: y1 / height, w: rw / width, h: (by1 - y1) / height });
      }
      const m = c > 0 ? s / c : (rawProfile[0] + rawProfile[rh - 1]) / 2;
      bgProfile.fill(m);
      return m;
    };

    if (bgMode === 'localTB') {
      bgMean = computeLocalTB();
    } else if (bgMode === 'localRing') {
      let s = 0, c = 0;
      const rx0 = Math.max(0, x0 - pad), ry0 = Math.max(0, y0 - pad);
      const rx1 = Math.min(width, x1 + pad), ry1 = Math.min(height, y1 + pad);
      if (ry0 < y0) {
        const r = sampleBoxMean(data, width, height, rx0, ry0, rx1, y0);
        s += r.sum; c += r.cnt;
        bgRects.push({ x: rx0 / width, y: ry0 / height, w: (rx1 - rx0) / width, h: (y0 - ry0) / height });
      }
      if (y1 < ry1) {
        const r = sampleBoxMean(data, width, height, rx0, y1, rx1, ry1);
        s += r.sum; c += r.cnt;
        bgRects.push({ x: rx0 / width, y: y1 / height, w: (rx1 - rx0) / width, h: (ry1 - y1) / height });
      }
      if (rx0 < x0) {
        const r = sampleBoxMean(data, width, height, rx0, y0, x0, y1);
        s += r.sum; c += r.cnt;
        bgRects.push({ x: rx0 / width, y: y0 / height, w: (x0 - rx0) / width, h: rh / height });
      }
      if (x1 < rx1) {
        const r = sampleBoxMean(data, width, height, x1, y0, rx1, y1);
        s += r.sum; c += r.cnt;
        bgRects.push({ x: x1 / width, y: y0 / height, w: (rx1 - x1) / width, h: rh / height });
      }
      bgMean = c > 0 ? s / c : (rawProfile[0] + rawProfile[rh - 1]) / 2;
      bgProfile.fill(bgMean);
    } else if (bgMode === 'manualRoi') {
      const grpBg = manualBgLookup && roi.groupId && manualBgLookup.byGroup[roi.groupId];
      const globBg = manualBgLookup && manualBgLookup.global;
      if (grpBg !== undefined && grpBg !== null) {
        bgMean = grpBg; bgProfile.fill(bgMean);
      } else if (globBg !== undefined && globBg !== null) {
        bgMean = globBg; bgProfile.fill(bgMean);
      } else {
        bgFallback = true;
        bgMean = computeLocalTB();
      }
    } else if (bgMode === 'baseline1D') {
      const edgeN = Math.max(1, Math.min(2, Math.floor(rh / 4)));
      let topV = 0, botV = 0;
      for (let i = 0; i < edgeN; i++) {
        topV += rawProfile[i];
        botV += rawProfile[rh - 1 - i];
      }
      topV /= edgeN; botV /= edgeN;
      let bSum = 0;
      for (let ry = 0; ry < rh; ry++) {
        const frac = rh > 1 ? ry / (rh - 1) : 0.5;
        bgProfile[ry] = topV * (1 - frac) + botV * frac;
        bSum += bgProfile[ry];
      }
      bgMean = bSum / rh;
    } else {
      bgMean = 0; bgProfile.fill(0);
    }

    // Polarity determination
    const pol = (cfg && cfg.polarity) || 'auto';
    let darkBand;
    if (pol === 'dark') darkBand = true;
    else if (pol === 'bright') darkBand = false;
    else {
      if (bgMode === 'none') {
        const edgeMean = (rawProfile[0] + rawProfile[rh - 1]) / 2;
        darkBand = roiMean < edgeMean;
      } else {
        darkBand = roiMean < bgMean;
      }
    }

    let rawSignalSum = 0;
    let netSum = 0;
    const netProfile = new Float32Array(rh);
    const sigProfile = new Float32Array(rh);
    const sigBgProfile = new Float32Array(rh);

    for (let ry = 0; ry < rh; ry++) {
      const sig = darkBand ? (1 - rawProfile[ry]) : rawProfile[ry];
      const bgSig = (bgMode === 'none') ? 0 : (darkBand ? (1 - bgProfile[ry]) : bgProfile[ry]);
      sigProfile[ry] = sig;
      sigBgProfile[ry] = bgSig;
      rawSignalSum += sig * rw;
      const diff = (bgMode === 'none') ? sig : Math.max(0, sig - bgSig);
      netProfile[ry] = diff;
      netSum += diff * rw;
    }

    // --- Bio-Rad Multi-Band Splitting inside this ROI ---
    let rawBands;
    if (Array.isArray(roi.manualBands) && roi.manualBands.length > 0) {
      rawBands = roi.manualBands.map(mb => ({
        id: mb.id || uid('sb'),
        y0: Math.max(0, Math.min(0.98, mb.y0)),
        y1: Math.max(0.02, Math.min(1, mb.y1)),
        yPeak: mb.yPeak
      })).sort((a, b) => a.y0 - b.y0);
    } else if (cfg && cfg.splitBands !== false) {
      rawBands = detectSubBands(netProfile, cfg.peakSensitivity ?? 45).map((b, bi) => ({
        id: `${roi.id}_b${bi + 1}`,
        y0: b.y0, y1: b.y1, yPeak: b.yPeak
      }));
    } else {
      rawBands = [{ id: `${roi.id}_b1`, y0: 0, y1: 1, yPeak: 0.5 }];
    }

    // Quantify EVERY sub-band separately!
    const bands = [];
    let bandsNetTotal = 0;
    const savedNames = roi.bandNames || {};
    rawBands.forEach((sb, bi) => {
      const r0 = Math.max(0, Math.min(rh - 1, Math.floor(sb.y0 * rh)));
      const r1 = Math.max(r0 + 1, Math.min(rh, Math.ceil(sb.y1 * rh)));
      const areaPx = rw * (r1 - r0);
      let bRaw = 0, bNet = 0, bPeakVal = -1, bPeakRow = Math.floor((r0 + r1) / 2);

      // For baseline1D with multiple bands, draw per-band valley-to-valley linear baseline
      const useLocalValley = (bgMode === 'baseline1D' && rawBands.length > 1);
      const vStart = sigProfile[r0];
      const vEnd = sigProfile[Math.min(rh - 1, r1 - 1)];

      for (let ry = r0; ry < r1; ry++) {
        const sv = sigProfile[ry];
        const frac = (r1 - r0) > 1 ? (ry - r0) / (r1 - r0 - 1) : 0.5;
        const bv = useLocalValley ? (vStart * (1 - frac) + vEnd * frac) : sigBgProfile[ry];
        const nv = (bgMode === 'none') ? sv : Math.max(0, sv - bv);
        bRaw += sv * rw;
        bNet += nv * rw;
        if (nv > bPeakVal) { bPeakVal = nv; bPeakRow = ry; }
      }
      const bBgVol = Math.max(0, bRaw - bNet);
      const yPeakRel = (bPeakRow + 0.5) / rh;
      const gelYNorm = roi.y + yPeakRel * roi.h;
      const est = markers ? estimateSize(gelYNorm, markers) : null;
      const bId = sb.id || `${roi.id}_b${bi + 1}`;

      bandsNetTotal += bNet;
      bands.push({
        id: bId,
        index: bi + 1,
        name: sb.name || savedNames[bId] || savedNames[bi] || '',
        y0: sb.y0,
        y1: sb.y1,
        yPeak: +yPeakRel.toFixed(4),
        gelYNorm: +gelYNorm.toFixed(4),
        rf: +Math.max(0, Math.min(1, gelYNorm)).toFixed(3),
        estSize: est ? est.size : null,
        estUnit: est ? est.unit : '',
        areaPx,
        rawIntDen: bRaw,
        bgTotal: bBgVol,
        netIntDen: bNet,
        peakHeight: Math.max(0, bPeakVal),
        bandPct: 0,
        relQty: 1,
        ctrlRatio: null,
        ctrlNorm: null,
        isRef: false,
        color: BAND_PALETTE[bi % BAND_PALETTE.length]
      });
    });

    // Compute Bio-Rad Band % (within-ROI percentage of each sub-band!)
    for (const b of bands) {
      b.bandPct = bandsNetTotal > 1e-6 ? (b.netIntDen / bandsNetTotal) * 100 : (bands.length ? 100 / bands.length : 0);
    }

    // If multi-band split detected >=2 bands, ROI total netIntDen = sum of its detected bands
    const effectiveNet = bands.length > 1 ? bandsNetTotal : netSum;
    const bgTotal = (bgMode === 'none') ? 0 : Math.max(0, rawSignalSum - effectiveNet);

    return {
      pxCount,
      rawMean: roiMean,
      rawIntDen: rawSignalSum,
      bgMean: (bgMode === 'none') ? 0 : bgMean,
      bgTotal,
      darkBand,
      netIntDen: effectiveNet,
      profile: netProfile,
      sigProfile,
      sigBgProfile,
      bgRects,
      bgFallback,
      bands
    };
  }

  function recomputeAllRois(analysis, markers = null) {
    ensureDensState(analysis);
    const cfg = analysis.densConfig;
    const rois = analysis.rois;
    const groups = analysis.groups;
    const activeMarkers = markers
      || (typeof getActiveEditTarget === 'function' && typeof appState !== 'undefined'
        ? getActiveEditTarget(appState).markers
        : (typeof appState !== 'undefined' ? appState.markers : null));

    // Step 1: Compute manual BG ROIs first
    const bgByGroupAcc = {};
    let globalBgSum = 0, globalBgPx = 0;
    for (const roi of rois) {
      if (!roi.isBg) continue;
      const m = computeRoi(roi, cfg, null, activeMarkers);
      if (m) {
        roi.pxCount = m.pxCount;
        roi.rawMean = m.rawMean;
        roi.rawIntDen = m.rawIntDen;
        roi.bgMean = m.bgMean;
        roi.bgTotal = m.bgTotal;
        roi.netIntDen = 0;
        roi.relative = 0;
        roi.groupRel = 0;
        roi.groupSharePct = 0;
        roi.ctrlRatio = null;
        roi.ctrlNorm = null;
        roi.bands = [];
        roi._profile = m.netProfile;
        roi._sigProfile = m.rawProfile;
        roi._sigBgProfile = m.bgProfile;
        roi._bgRects = [];
        roi._bgFallback = false;

        globalBgSum += m.rawMean * m.pxCount;
        globalBgPx += m.pxCount;
        if (roi.groupId) {
          if (!bgByGroupAcc[roi.groupId]) bgByGroupAcc[roi.groupId] = { sum: 0, px: 0 };
          bgByGroupAcc[roi.groupId].sum += m.rawMean * m.pxCount;
          bgByGroupAcc[roi.groupId].px += m.pxCount;
        }
      }
    }

    const manualBgLookup = {
      global: globalBgPx > 0 ? (globalBgSum / globalBgPx) : null,
      byGroup: {}
    };
    for (const [gid, acc] of Object.entries(bgByGroupAcc)) {
      if (acc.px > 0) manualBgLookup.byGroup[gid] = acc.sum / acc.px;
    }

    // Step 2: Compute all signal ROIs & their Bio-Rad sub-bands
    for (const roi of rois) {
      if (roi.isBg) continue;
      const m = computeRoi(roi, cfg, manualBgLookup, activeMarkers);
      if (m) {
        roi.pxCount = m.pxCount;
        roi.rawIntDen = m.rawIntDen;
        roi.bgMean = m.bgMean;
        roi.bgTotal = m.bgTotal;
        roi.rawMean = m.rawMean;
        roi.darkBand = m.darkBand;
        roi.netIntDen = m.netIntDen;
        roi.bands = m.bands;
        roi._profile = m.profile;
        roi._sigProfile = m.sigProfile;
        roi._sigBgProfile = m.sigBgProfile;
        roi._bgRects = m.bgRects;
        roi._bgFallback = m.bgFallback;
      }
    }

    // Step 3: Per-group independent statistics + per-sub-band Rel. Qty
    const groupStats = {};
    const groupBandMap = {};

    for (const g of groups) {
      const gRois = rois.filter(r => !r.isBg && r.groupId === g.id);
      groupBandMap[g.id] = gRois;

      if (!gRois.length) {
        groupStats[g.id] = { count: 0, totalBands: 0, sum: 0, mean: 0, sd: 0, cvPct: 0, bgUsedFallback: false };
        continue;
      }

      let ref = gRois.find(r => r.id === g.refRoiId) || gRois[0];
      g.refRoiId = ref.id;
      const refVal = (ref && ref.netIntDen > 1e-6) ? ref.netIntDen : 1;

      // Reference band for sub-band Rel. Qty: first band of ref ROI (or selected refBandId)
      const allGroupSubBands = gRois.flatMap(r => r.bands || []);
      let refSub = allGroupSubBands.find(b => b.id === g.refBandId) || (ref.bands && ref.bands[0]) || allGroupSubBands[0];
      if (refSub) g.refBandId = refSub.id;
      const refSubVal = (refSub && refSub.netIntDen > 1e-6) ? refSub.netIntDen : 1;

      const vals = gRois.map(r => r.netIntDen || 0);
      const sum = vals.reduce((a, b) => a + b, 0);
      const mean = sum / vals.length;
      const variance = vals.length > 1
        ? vals.reduce((acc, v) => acc + (v - mean) ** 2, 0) / (vals.length - 1)
        : 0;
      const sd = Math.sqrt(variance);
      const cvPct = mean > 1e-6 ? (sd / mean) * 100 : 0;

      for (const r of gRois) {
        r.groupRel = (r.netIntDen || 0) / refVal;
        r.relative = r.groupRel;
        r.groupSharePct = sum > 1e-6 ? ((r.netIntDen || 0) / sum) * 100 : 0;
        r.ctrlRatio = null;
        r.ctrlNorm = null;
        for (const b of (r.bands || [])) {
          b.relQty = (b.netIntDen || 0) / refSubVal;
          b.isRef = !!(refSub && b.id === refSub.id);
          b.ctrlRatio = null;
          b.ctrlNorm = null;
        }
      }

      groupStats[g.id] = {
        count: gRois.length,
        totalBands: allGroupSubBands.length,
        sum, mean, sd, cvPct,
        bgUsedFallback: gRois.some(r => r._bgFallback)
      };
    }

    // Step 4: Optional Loading Control normalization (Target / Control per lane & per sub-band)
    const ctrlGroup = groups.find(g => g.isControl);
    if (ctrlGroup) {
      const ctrlRois = groupBandMap[ctrlGroup.id] || [];
      if (ctrlRois.length) {
        for (const g of groups) {
          if (g.id === ctrlGroup.id) continue;
          const gRois = groupBandMap[g.id] || [];
          gRois.forEach((r, idx) => {
            const cRoi = ctrlRois[idx];
            if (cRoi && cRoi.netIntDen > 1e-6) {
              r.ctrlRatio = (r.netIntDen || 0) / cRoi.netIntDen;
              for (const b of (r.bands || [])) {
                b.ctrlRatio = (b.netIntDen || 0) / cRoi.netIntDen;
              }
            }
          });
          const refRoi = gRois.find(r => r.id === g.refRoiId) || gRois[0];
          const refRatio = (refRoi && refRoi.ctrlRatio && refRoi.ctrlRatio > 1e-9) ? refRoi.ctrlRatio : null;
          if (refRatio) {
            for (const r of gRois) {
              if (r.ctrlRatio !== null) r.ctrlNorm = r.ctrlRatio / refRatio;
            }
          }
          const allSubs = gRois.flatMap(r => r.bands || []);
          const refSub = allSubs.find(b => b.id === g.refBandId) || allSubs[0];
          const refSubCtrl = (refSub && refSub.ctrlRatio && refSub.ctrlRatio > 1e-9) ? refSub.ctrlRatio : null;
          if (refSubCtrl) {
            for (const b of allSubs) {
              if (b.ctrlRatio !== null) b.ctrlNorm = b.ctrlRatio / refSubCtrl;
            }
          }
        }
      }
    }

    const activeGrp = groups.find(g => g.id === analysis.activeGroupId);
    analysis.refRoiId = activeGrp ? activeGrp.refRoiId : null;
    analysis._groupStats = groupStats;
  }

  function hexToRgba(hex, alpha) {
    const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex || '#14b8a6');
    if (!m) return `rgba(20, 184, 166, ${alpha})`;
    return `rgba(${parseInt(m[1], 16)}, ${parseInt(m[2], 16)}, ${parseInt(m[3], 16)}, ${alpha})`;
  }

  function drawProfileChart(canvas, analysis, selectedRoiId, selectedBandId = null) {
    if (!canvas) return;
    ensureDensState(analysis);
    const ctx = canvas.getContext('2d');
    const w = canvas.width, h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    const cfg = analysis.densConfig;
    const rois = analysis.rois || [];
    const signalRois = rois.filter(r => !r.isBg);

    if (!signalRois.length) {
      ctx.fillStyle = '#64748b';
      ctx.font = '11px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(typeof t === 'function' ? t('noRoiChart') : 'No ROI selected', w / 2, h / 2 + 4);
      return;
    }

    const sel = rois.find(r => r.id === selectedRoiId && !r.isBg) || signalRois[signalRois.length - 1];
    const activeGroupId = sel ? sel.groupId : analysis.activeGroupId;
    const groupObj = analysis.groups.find(g => g.id === activeGroupId) || analysis.groups[0];
    const groupRois = signalRois.filter(r => r.groupId === groupObj.id);
    const hasCtrlNorm = groupRois.some(r => r.ctrlNorm !== null && r.ctrlNorm !== undefined);

    const mode = cfg.chartMode || 'profile';
    if (mode === 'profile') {
      if (!sel || !sel._sigProfile || !sel._sigProfile.length) return;
      const sig = sel._sigProfile;
      const bg = sel._sigBgProfile || new Float32Array(sig.length);
      const n = sig.length;
      let maxV = 0.05;
      for (let i = 0; i < n; i++) {
        if (sig[i] > maxV) maxV = sig[i];
        if (bg[i] > maxV) maxV = bg[i];
      }
      maxV = Math.min(1.05, maxV * 1.15);
      const padL = 8, padR = 8, padT = 20, padB = 14;
      const cw = w - padL - padR, ch = h - padT - padB;
      const toX = (i) => padL + (i / Math.max(1, n - 1)) * cw;
      const toY = (v) => padT + ch - (Math.max(0, v) / maxV) * ch;

      const bands = sel.bands || [];
      if (bands.length) {
        bands.forEach((b) => {
          const r0 = Math.max(0, Math.min(n - 1, Math.floor(b.y0 * n)));
          const r1 = Math.max(r0 + 1, Math.min(n, Math.ceil(b.y1 * n)));
          const isSelB = selectedBandId && b.id === selectedBandId;
          const useLocalValley = (cfg.bgMode === 'baseline1D' && bands.length > 1);
          const vStart = sig[r0], vEnd = sig[Math.min(n - 1, r1 - 1)];

          ctx.beginPath();
          for (let i = r0; i < r1; i++) {
            const frac = (r1 - r0) > 1 ? (i - r0) / (r1 - r0 - 1) : 0.5;
            const bv = useLocalValley ? (vStart * (1 - frac) + vEnd * frac) : bg[i];
            const px = toX(i), py = toY(Math.max(sig[i], bv));
            if (i === r0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
          }
          for (let i = r1 - 1; i >= r0; i--) {
            const frac = (r1 - r0) > 1 ? (i - r0) / (r1 - r0 - 1) : 0.5;
            const bv = useLocalValley ? (vStart * (1 - frac) + vEnd * frac) : bg[i];
            ctx.lineTo(toX(i), toY(bv));
          }
          ctx.closePath();
          ctx.fillStyle = hexToRgba(b.color, isSelB ? 0.54 : 0.30);
          ctx.fill();

          ctx.save();
          ctx.strokeStyle = hexToRgba(b.color, 0.72);
          ctx.lineWidth = isSelB ? 1.6 : 0.9;
          ctx.setLineDash([2, 2]);
          ctx.beginPath();
          ctx.moveTo(toX(r0), padT); ctx.lineTo(toX(r0), padT + ch);
          ctx.moveTo(toX(r1 - 1), padT); ctx.lineTo(toX(r1 - 1), padT + ch);
          ctx.stroke();
          ctx.restore();

          const pkIdx = Math.max(0, Math.min(n - 1, Math.round(b.yPeak * (n - 1))));
          ctx.fillStyle = b.color;
          ctx.font = 'bold 9.5px monospace';
          ctx.textAlign = 'center';
          ctx.fillText(`#${b.index}${b.isRef ? '★' : ''}`, toX(pkIdx), Math.max(padT + 8, toY(sig[pkIdx]) - 3));
        });
      }

      ctx.beginPath();
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 1.3;
      ctx.setLineDash([4, 3]);
      for (let i = 0; i < n; i++) {
        const px = toX(i), py = toY(bg[i]);
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.beginPath();
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 1.6;
      for (let i = 0; i < n; i++) {
        const px = toX(i), py = toY(sig[i]);
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.stroke();

      ctx.fillStyle = '#94a3b8';
      ctx.font = '10px monospace';
      ctx.textAlign = 'left';
      ctx.fillText(`${sel.label} (${bands.length} bands) · ΣNet:${(sel.netIntDen || 0).toFixed(1)} · BG:${((sel.bgMean || 0) * 100).toFixed(1)}%`, 8, 12);
      return;
    }

    // Sub-Band Comparison Bar Chart for Selected ROI (shows Rel. Qty relative to ★ reference band!)
    if (mode === 'bandBars') {
      const selBands = (sel && sel.bands && sel.bands.length) ? sel.bands : [];
      if (!selBands.length) return;
      const vals = selBands.map(b => b.relQty || 0);
      const maxV = Math.max(1.1, ...vals);
      const padL = 10, padR = 10, padT = 22, padB = 18;
      const step = (w - padL - padR) / selBands.length;
      const bw = Math.max(10, Math.min(34, step - 6));
      ctx.fillStyle = '#94a3b8';
      ctx.font = '10px monospace';
      ctx.textAlign = 'left';
      ctx.fillText(`${sel.label} — Rel. Qty (★=1.00)`, 8, 11);
      selBands.forEach((b, i) => {
        const val = vals[i];
        const barH = (val / maxV) * (h - padT - padB);
        const bx = padL + i * step + (step - bw) / 2;
        const by = h - padB - barH;
        ctx.fillStyle = (selectedBandId && b.id === selectedBandId) ? '#3b82f6' : b.color;
        ctx.fillRect(bx, by, bw, barH);
        ctx.fillStyle = '#94a3b8';
        ctx.font = '9.5px monospace';
        ctx.textAlign = 'center';
        const tag = (b.name ? b.name.slice(0, 5) : `#${b.index}`) + (b.isRef ? '★' : '');
        ctx.fillText(tag, bx + bw / 2, h - 5);
        ctx.fillStyle = '#e2e8f0';
        ctx.fillText(val.toFixed(2), bx + bw / 2, Math.max(19, by - 3));
      });
      return;
    }

    // Group ROI Bar Chart across lanes
    const metricVals = groupRois.map(r => hasCtrlNorm ? (r.ctrlNorm || 0) : (r.groupRel || 0));
    const maxVal = Math.max(1.1, ...metricVals);
    const padL = 10, padR = 10, padT = 22, padB = 18;
    const step = (w - padL - padR) / groupRois.length;
    const bw = Math.max(8, Math.min(34, step - 6));

    ctx.fillStyle = '#94a3b8';
    ctx.font = '10px monospace';
    ctx.textAlign = 'left';
    const modeTag = hasCtrlNorm ? 'Norm/Ctrl' : 'Rel';
    ctx.fillText(`${groupObj.name} (${modeTag})`, 8, 11);

    groupRois.forEach((roi, i) => {
      const val = metricVals[i];
      const barH = (val / maxVal) * (h - padT - padB);
      const bx = padL + i * step + (step - bw) / 2;
      const by = h - padB - barH;
      ctx.fillStyle = roi.id === sel.id ? '#3b82f6' : (groupObj.color || '#14b8a6');
      ctx.fillRect(bx, by, bw, barH);
      ctx.fillStyle = '#94a3b8';
      ctx.font = '9.5px monospace';
      ctx.textAlign = 'center';
      const shortLbl = (roi.label || `#${i + 1}`).slice(0, 6);
      ctx.fillText(shortLbl, bx + bw / 2, h - 5);
      ctx.fillStyle = '#e2e8f0';
      ctx.fillText(val.toFixed(2), bx + bw / 2, Math.max(19, by - 3));
    });
  }

  function roisToCsv(analysis, sep = ',') {
    ensureDensState(analysis);
    const cfg = analysis.densConfig;
    const rois = analysis.rois || [];
    const groups = analysis.groups || [];
    const groupById = Object.fromEntries(groups.map(g => [g.id, g]));
    const esc = (v) => {
      const s = String(v ?? '');
      return sep === ',' ? `"${s.replace(/"/g, '""')}"` : s.replace(/\t/g, ' ');
    };
    const row = (cols) => cols.join(sep);

    const lines = [row([
      'Group', 'ROI_Lane', 'Band_No', 'Band_Name', 'Ref', 'Est_Size', 'Rf', 'Area_px',
      'Raw_Vol', 'BG_Mode', 'BG_Vol', 'Adj_Vol_Net', 'Band_Pct_In_ROI',
      'Peak_Height', 'Rel_Qty', 'ROI_Group_Rel', 'Target_Over_Ctrl', 'Norm_Fold_Ctrl'
    ])];

    for (const g of groups) {
      const gRois = rois.filter(r => !r.isBg && r.groupId === g.id);
      for (const r of gRois) {
        const bands = (r.bands && r.bands.length) ? r.bands : [{
          index: 1, name: '', isRef: r.id === g.refRoiId, estSize: null, estUnit: '', rf: +(r.y + r.h / 2).toFixed(3),
          areaPx: r.pxCount || 0, rawIntDen: r.rawIntDen || 0, bgTotal: r.bgTotal || 0,
          netIntDen: r.netIntDen || 0, bandPct: 100, peakHeight: 0, relQty: r.groupRel || 0,
          ctrlRatio: r.ctrlRatio, ctrlNorm: r.ctrlNorm
        }];
        for (const b of bands) {
          const cr = (b.ctrlRatio !== null && b.ctrlRatio !== undefined) ? b.ctrlRatio.toFixed(4) : ((r.ctrlRatio !== null && r.ctrlRatio !== undefined) ? r.ctrlRatio.toFixed(4) : '');
          const cn = (b.ctrlNorm !== null && b.ctrlNorm !== undefined) ? b.ctrlNorm.toFixed(4) : ((r.ctrlNorm !== null && r.ctrlNorm !== undefined) ? r.ctrlNorm.toFixed(4) : '');
          const szStr = b.estSize !== null ? formatSize(b.estSize, b.estUnit) : '';
          lines.push(row([
            esc(g.name || 'Group'), esc(r.label || ''), b.index, esc(b.name || ''), b.isRef ? 'REF' : '',
            esc(szStr), b.rf.toFixed(3), b.areaPx,
            b.rawIntDen.toFixed(2), cfg.bgMode, b.bgTotal.toFixed(2), b.netIntDen.toFixed(2),
            b.bandPct.toFixed(2), b.peakHeight.toFixed(4), b.relQty.toFixed(4),
            (r.groupRel || 0).toFixed(4), cr, cn
          ]));
        }
      }
    }

    const bgRois = rois.filter(r => r.isBg);
    for (const r of bgRois) {
      const gName = (r.groupId && groupById[r.groupId]) ? groupById[r.groupId].name : 'Global';
      lines.push(row([
        esc(gName), esc(r.label || 'BG'), 'BG', '', '', '', '', r.pxCount || 0,
        (r.rawIntDen || 0).toFixed(2), cfg.bgMode, (r.bgTotal || 0).toFixed(2), '0.00', '0.00', '0.0000', '', '', '', ''
      ]));
    }

    lines.push('');
    lines.push(row(['Group_Summary', 'Role', 'ROI_Count', 'Total_Bands', 'Sum_Net_Vol', 'Mean_ROI_Net', 'SD', 'CV_Pct']));
    const stats = analysis._groupStats || {};
    for (const g of groups) {
      const st = stats[g.id] || { count: 0, totalBands: 0, sum: 0, mean: 0, sd: 0, cvPct: 0 };
      lines.push(row([
        esc(g.name || 'Group'), g.isControl ? 'Control' : 'Target',
        st.count, st.totalBands || 0, st.sum.toFixed(2), st.mean.toFixed(2), st.sd.toFixed(2), st.cvPct.toFixed(2)
      ]));
    }
    return lines.join('\n');
  }

  return {
    getCalibration, estimateSize, formatSize,
    ensureDensState, detectSubBands, computeRoi, recomputeAllRois, drawProfileChart, roisToCsv
  };
})();
