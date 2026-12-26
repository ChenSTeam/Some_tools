// Scientific Analysis: Piecewise Log-Linear Band Size Estimator (bp/kDa) & Band Densitometry
// 科学定量分析模块：分段对数线性分子量/片段大小估算（含 R²）与局部背景扣除灰度定量

const GelAnalysis = (() => {
  function getCalibration(markers) {
    for (const mk of markers) {
      const valid = mk.bands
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

  function computeRoi(roi) {
    const pg = ImagePipeline.getProcessedGray();
    if (!pg) return null;
    const { data, width, height } = pg;

    const x0 = Math.max(0, Math.min(width - 1, Math.round(roi.x * width)));
    const y0 = Math.max(0, Math.min(height - 1, Math.round(roi.y * height)));
    const x1 = Math.max(x0 + 1, Math.min(width, Math.round((roi.x + roi.w) * width)));
    const y1 = Math.max(y0 + 1, Math.min(height, Math.round((roi.y + roi.h) * height)));
    const rw = x1 - x0, rh = y1 - y0;

    const pad = Math.max(2, Math.min(6, Math.round(rh * 0.2)));
    let bgSum = 0, bgCnt = 0;
    for (let y = Math.max(0, y0 - pad); y < y0; y++) {
      for (let x = x0; x < x1; x++) { bgSum += data[y * width + x]; bgCnt++; }
    }
    for (let y = y1; y < Math.min(height, y1 + pad); y++) {
      for (let x = x0; x < x1; x++) { bgSum += data[y * width + x]; bgCnt++; }
    }

    let rawSum = 0;
    const profile = new Float32Array(rh);
    for (let y = y0; y < y1; y++) {
      let rowSum = 0;
      for (let x = x0; x < x1; x++) rowSum += data[y * width + x];
      rawSum += rowSum;
      profile[y - y0] = rowSum / rw;
    }
    const pxCount = rw * rh;
    const roiMean = rawSum / pxCount;
    const bgMean = bgCnt > 0 ? bgSum / bgCnt : (profile[0] + profile[rh - 1]) / 2;

    const darkBand = roiMean < bgMean;
    let netSum = 0;
    const netProfile = new Float32Array(rh);
    for (let ry = 0; ry < rh; ry++) {
      const clamped = Math.max(0, darkBand ? (bgMean - profile[ry]) : (profile[ry] - bgMean));
      netProfile[ry] = clamped;
      netSum += clamped * rw;
    }

    return { pxCount, rawMean: roiMean, bgMean, darkBand, netIntDen: netSum, profile: netProfile };
  }

  function recomputeAllRois(analysis) {
    const rois = analysis.rois || [];
    if (!rois.length) return;
    for (const roi of rois) {
      const m = computeRoi(roi);
      if (m) {
        roi.netIntDen = m.netIntDen;
        roi.bgMean = m.bgMean;
        roi.rawMean = m.rawMean;
        roi.darkBand = m.darkBand;
        roi._profile = m.profile;
      }
    }
    const ref = rois.find(r => r.id === analysis.refRoiId) || rois[0];
    if (ref) analysis.refRoiId = ref.id;
    const refVal = (ref && ref.netIntDen > 1e-6) ? ref.netIntDen : 1;
    for (const roi of rois) roi.relative = roi.netIntDen / refVal;
  }

  function drawProfileChart(canvas, rois, selectedRoiId) {
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const w = canvas.width, h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    if (!rois.length) {
      ctx.fillStyle = '#64748b';
      ctx.font = '11px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(typeof t === 'function' ? t('noRoiChart') : 'No ROI selected', w / 2, h / 2 + 4);
      return;
    }

    const sel = rois.find(r => r.id === selectedRoiId) || rois[rois.length - 1];
    if (rois.length >= 2) {
      const maxRel = Math.max(1.1, ...rois.map(r => r.relative || 0));
      const padL = 10, padR = 10, padT = 16, padB = 18;
      const bw = Math.min(34, (w - padL - padR) / rois.length - 6);
      const step = (w - padL - padR) / rois.length;
      rois.forEach((roi, i) => {
        const barH = ((roi.relative || 0) / maxRel) * (h - padT - padB);
        const bx = padL + i * step + (step - bw) / 2;
        const by = h - padB - barH;
        ctx.fillStyle = roi.id === sel.id ? '#3b82f6' : '#14b8a6';
        ctx.fillRect(bx, by, bw, barH);
        ctx.fillStyle = '#94a3b8';
        ctx.font = '10px monospace';
        ctx.textAlign = 'center';
        ctx.fillText(roi.label || `#${i + 1}`, bx + bw / 2, h - 5);
        ctx.fillStyle = '#e2e8f0';
        ctx.fillText((roi.relative || 0).toFixed(2), bx + bw / 2, Math.max(10, by - 3));
      });
    } else if (sel && sel._profile) {
      const prof = sel._profile;
      const maxP = Math.max(0.05, ...prof);
      ctx.beginPath();
      ctx.strokeStyle = '#14b8a6';
      ctx.lineWidth = 2;
      for (let i = 0; i < prof.length; i++) {
        const px = 8 + (i / Math.max(1, prof.length - 1)) * (w - 16);
        const py = h - 12 - (prof[i] / maxP) * (h - 24);
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.stroke();
      ctx.fillStyle = '#94a3b8';
      ctx.font = '10px monospace';
      ctx.textAlign = 'left';
      ctx.fillText(`${sel.label} 1D Profile (Net IntDen: ${sel.netIntDen.toFixed(1)})`, 8, 12);
    }
  }

  function roisToCsv(rois) {
    const header = 'Index,Label,Net_Integrated_Density,Relative_Ratio,Local_BG_Mean,Band_Mean';
    const lines = rois.map((r, i) =>
      `${i + 1},"${(r.label || `Band ${i + 1}`).replace(/"/g, '""')}",${(r.netIntDen || 0).toFixed(2)},${(r.relative || 0).toFixed(4)},${(r.bgMean || 0).toFixed(4)},${(r.rawMean || 0).toFixed(4)}`
    );
    return [header, ...lines].join('\n');
  }

  return { getCalibration, estimateSize, formatSize, computeRoi, recomputeAllRois, drawProfileChart, roisToCsv };
})();
