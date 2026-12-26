// Unified Figure Layout (Multi-Channel Collage + Exact Auto-Fit Bounding Box) & Canvas2D Renderer
// 统一排版布局引擎（多通道拼图、精确防裁切画布计算、处理矩阵与 Canvas2D 高清渲染）

const GelRenderer = (() => {
  const _mCvs = document.createElement('canvas');
  const _mCtx = _mCvs.getContext('2d');

  function measureTextW(text, fontSpec) {
    if (!text) return 0;
    _mCtx.font = fontSpec;
    return _mCtx.measureText(text).width;
  }

  // Build active panel list (1 panel for single gel, or N panels for Multi-Channel Collage)
  function getPanelDescriptors(gelCanvas, state, isCropMode = false) {
    const mc = state.multichannel;
    if (!isCropMode && mc && mc.enabled) {
      const panels = ImagePipeline.getMcPanels();
      if (panels && panels.length > 0) {
        return { isCollage: panels.length > 1, mode: mc.layout || 'horizontal', panels };
      }
    }
    return {
      isCollage: false,
      mode: 'single',
      panels: [{ id: 'main', title: '', color: '#ffffff', canvas: gelCanvas, isMerge: false }]
    };
  }

  // Compute exact pixel rects for every panel inside the gel block (relative to gelX, gelY)
  function computePanelsBlock(gelCanvas, state, isCropMode = false) {
    const desc = getPanelDescriptors(gelCanvas, state, isCropMode);
    const panels = desc.panels;
    const mc = state.multichannel;
    const gap = desc.isCollage ? (mc.gap ?? 18) : 0;
    const showTitles = desc.isCollage && mc.showTitles;
    const titleFs = mc.titleFontSize || 13;
    const titleBarH = showTitles ? (titleFs + 10) : 0;

    const pW = panels[0].canvas.width;
    const pH = panels[0].canvas.height;
    const rects = [];
    let blockW = pW, blockH = pH;

    if (!desc.isCollage || desc.mode === 'merge') {
      rects.push({ ...panels[0], rx: 0, ry: 0, rw: pW, rh: pH, titleY: null });
      blockW = pW; blockH = pH;
    } else if (desc.mode === 'horizontal') {
      panels.forEach((p, idx) => {
        const rx = idx * (pW + gap);
        rects.push({ ...p, rx, ry: titleBarH, rw: pW, rh: pH, titleY: showTitles ? (titleBarH - 6) : null });
      });
      blockW = panels.length * pW + (panels.length - 1) * gap;
      blockH = titleBarH + pH;
    } else if (desc.mode === 'vertical') {
      panels.forEach((p, idx) => {
        const ry = idx * (pH + gap + titleBarH) + titleBarH;
        rects.push({ ...p, rx: 0, ry, rw: pW, rh: pH, titleY: showTitles ? (ry - 6) : null });
      });
      blockW = pW;
      blockH = panels.length * (pH + titleBarH) + (panels.length - 1) * gap;
    } else {
      // 2x2 Grid
      const cols = Math.min(2, panels.length);
      const rows = Math.ceil(panels.length / cols);
      panels.forEach((p, idx) => {
        const c = idx % cols;
        const r = Math.floor(idx / cols);
        const rx = c * (pW + gap);
        const ry = r * (pH + gap + titleBarH) + titleBarH;
        rects.push({ ...p, rx, ry, rw: pW, rh: pH, titleY: showTitles ? (ry - 6) : null });
      });
      blockW = cols * pW + (cols - 1) * gap;
      blockH = rows * (pH + titleBarH) + (rows - 1) * gap;
    }

    return {
      isCollage: desc.isCollage,
      mode: desc.mode,
      showTitles,
      titleFs,
      titleBarH,
      panelW: pW,
      panelH: pH,
      blockW,
      blockH,
      rects
    };
  }

  // Compute exact unclipped margins by measuring EVERY rendered text & annotation bounding box!
  function computeExactAutoMargins(block, state) {
    const gelW = block.blockW;
    const gelH = block.blockH;
    const pad = Math.max(0, state.layout.extraPadding ?? 16);
    const fontFam = state.layout.fontFamily || 'Arial, Helvetica, sans-serif';
    const laneXs = getLanePositions(state.lanes);

    // Track bounding box relative to gel block origin (0, 0) .. (gelW, gelH)
    let minX = 0, minY = 0, maxX = gelW, maxY = gelH;
    const expand = (x0, y0, x1, y1) => {
      if (x0 < minX) minX = x0;
      if (y0 < minY) minY = y0;
      if (x1 > maxX) maxX = x1;
      if (y1 > maxY) maxY = y1;
    };

    const bw = state.layout.borderWidth || 0;
    if (bw > 0) expand(-bw, -bw, gelW + bw, gelH + bw);

    const topPanels = block.mode === 'horizontal'
      ? block.rects
      : [block.rects[0]];

    const lanePos = state.lanes.position || 'belowMatrix';
    const hasMatrix = state.matrix.enabled && state.matrix.rows.length > 0;
    let topCursorY = -10;

    const expandLanesBlock = (isBottom) => {
      if (!state.lanes.enabled) return;
      const fs = state.lanes.fontSize || 14;
      const weight = state.lanes.bold ? 'bold ' : '';
      const fontSpec = `${weight}${fs}px ${fontFam}`;
      const ang = state.lanes.angle || 0;
      const rad = (ang * Math.PI) / 180;
      let maxHUsed = fs + 6;
      const targetPanels = isBottom ? (block.mode === 'horizontal' ? block.rects : [block.rects[block.rects.length - 1]]) : topPanels;
      const baseY = isBottom ? (gelH + 12) : topCursorY;

      for (const tp of targetPanels) {
        for (let i = 0; i < state.lanes.count; i++) {
          const lbl = state.lanes.labels[i] ?? '';
          if (!lbl) continue;
          const tw = measureTextW(lbl, fontSpec);
          const lx = tp.rx + laneXs[i] * tp.rw;
          if (ang === 0 || isBottom) {
            if (isBottom) expand(lx - tw / 2, baseY, lx + tw / 2, baseY + fs + 4);
            else expand(lx - tw / 2, baseY - fs - 2, lx + tw / 2, baseY);
          } else {
            const dx = Math.cos(rad) * tw;
            const dy = Math.sin(rad) * tw;
            const hUsed = Math.abs(dy) + fs * 0.9;
            if (hUsed > maxHUsed) maxHUsed = hUsed;
            expand(
              Math.min(lx, lx + dx) - fs * 0.4,
              Math.min(baseY, baseY + dy) - fs * 0.6,
              Math.max(lx, lx + dx) + fs * 0.4,
              baseY + fs * 0.4
            );
          }
        }
      }
      if (!isBottom) topCursorY -= (maxHUsed + 6);
    };

    const expandMatrixBlock = () => {
      if (!hasMatrix) return;
      const mfs = state.matrix.fontSize || 13;
      const rh = state.matrix.rowHeight || 22;
      const titleFont = `bold ${mfs}px ${fontFam}`;
      const valFont = `${mfs}px ${fontFam}`;
      const rows = state.matrix.rows;
      if (state.matrix.showDivider) topCursorY -= 4;
      for (let ri = rows.length - 1; ri >= 0; ri--) {
        const row = rows[ri];
        const ry = topCursorY - rh / 2;
        const tw = measureTextW(row.title || '', titleFont);
        expand(-12 - tw - 6, ry - rh / 2, 0, ry + rh / 2);
        for (const tp of topPanels) {
          for (let i = 0; i < state.lanes.count; i++) {
            const val = formatMatrixCell(row.values ? row.values[i] : '');
            if (!val) continue;
            const vw = measureTextW(val, valFont);
            const lx = tp.rx + laneXs[i] * tp.rw;
            expand(lx - vw / 2, ry - rh / 2, lx + vw / 2, ry + rh / 2);
          }
        }
        topCursorY -= rh;
      }
      topCursorY -= 5;
    };

    // 1 & 2. Lane Labels + Treatment Matrix (ordered by lanes.position)
    if (lanePos === 'bottom') {
      expandMatrixBlock();
      expandLanesBlock(true);
    } else if (lanePos === 'aboveMatrix') {
      expandMatrixBlock();
      expandLanesBlock(false);
    } else {
      expandLanesBlock(false);
      expandMatrixBlock();
    }

    // 3. Group Brackets
    if (state.brackets.length) {
      for (const tp of topPanels) {
        const laneStep = laneXs.length > 1 ? (laneXs[1] - laneXs[0]) * tp.rw : tp.rw * 0.2;
        const padHalf = Math.min(laneStep * 0.34, 24);
        for (const br of state.brackets) {
          const i0 = Math.max(0, Math.min(laneXs.length - 1, br.startLane));
          const i1 = Math.max(0, Math.min(laneXs.length - 1, br.endLane));
          const x0 = tp.rx + Math.min(laneXs[i0], laneXs[i1]) * tp.rw - padHalf;
          const x1 = tp.rx + Math.max(laneXs[i0], laneXs[i1]) * tp.rw + padHalf;
          const by = topCursorY - (br.rowLevel || 0) * 28;
          const fs = br.fontSize || 12;
          const lw = measureTextW(br.label || '', `bold ${fs}px ${fontFam}`);
          const cx = (x0 + x1) / 2;
          expand(Math.min(x0, cx - lw / 2), by - fs - 6, Math.max(x1, cx + lw / 2), by + 6);
        }
      }
    }

    // 4. Marker Rulers (Left / Right)
    const markerPanels = block.mode === 'vertical' ? block.rects : [block.rects[0]];
    for (const mk of state.markers) {
      const isRight = mk.side === 'right';
      const edgeX = isRight ? gelW : 0;
      const tickLen = mk.tickLength || 7;
      const fs = mk.fontSize || 13;
      const fontSpec = `bold ${fs}px ${fontFam}`;

      if (mk.showUnitHeader && mk.unit) {
        const uw = measureTextW(`(${mk.unit})`, fontSpec);
        const topPanelY = markerPanels[0].ry;
        if (isRight) expand(edgeX, topPanelY - fs - 10, edgeX + tickLen + 5 + uw + 4, topPanelY);
        else expand(edgeX - tickLen - 5 - uw - 4, topPanelY - fs - 10, edgeX, topPanelY);
      }

      for (const mp of markerPanels) {
        for (const b of mk.bands) {
          const by = mp.ry + b.y * mp.rh;
          const bwTxt = measureTextW(b.label || String(b.value), fontSpec);
          if (isRight) expand(edgeX, by - fs * 0.65, edgeX + tickLen + 5 + bwTxt + 4, by + fs * 0.65);
          else expand(edgeX - tickLen - 5 - bwTxt - 4, by - fs * 0.65, edgeX, by + fs * 0.65);
        }
      }
    }

    // 5. ALL Free Annotations (never clip arrows, text, pointers, triangles, boxes!)
    for (const an of state.annotations) {
      const x1 = an.x * gelW, y1 = an.y * gelH;
      const x2 = (an.x2 ?? an.x) * gelW, y2 = (an.y2 ?? an.y) * gelH;
      const sw = an.strokeWidth || 2;

      if (an.type === 'pointer') {
        const onRight = x2 >= x1;
        const tipX = onRight ? Math.min(x1, x2) : Math.max(x1, x2);
        const tailX = onRight ? Math.max(x2, gelW + 14) : Math.min(x2, -14);
        const fs = an.fontSize || 13;
        const tw = measureTextW(an.text || 'Target', `${an.bold ? 'bold ' : ''}${fs}px ${fontFam}`);
        if (onRight) expand(tipX - 6, y1 - fs * 0.75, tailX + 6 + tw + 6, y1 + fs * 0.75);
        else expand(tailX - 6 - tw - 6, y1 - fs * 0.75, tipX + 6, y1 + fs * 0.75);
      } else if (an.type === 'text') {
        const fs = an.fontSize || 15;
        const tw = measureTextW(an.text || 'Label', `${an.bold ? 'bold ' : ''}${fs}px ${fontFam}`);
        expand(x1 - tw / 2 - 4, y1 - fs * 0.7, x1 + tw / 2 + 4, y1 + fs * 0.7);
      } else if (an.type === 'triangle') {
        const sz = 7 + sw * 2.2 + 4;
        expand(x1 - sz, y1 - sz, x1 + sz, y1 + sz);
      } else {
        // arrow or rect
        const padA = sw + 10;
        expand(Math.min(x1, x2) - padA, Math.min(y1, y2) - padA, Math.max(x1, x2) + padA, Math.max(y1, y2) + padA);
      }
    }

    return {
      mTop: Math.ceil(Math.max(0, -minY) + pad),
      mBot: Math.ceil(Math.max(0, maxY - gelH) + pad),
      mLeft: Math.ceil(Math.max(0, -minX) + pad),
      mRight: Math.ceil(Math.max(0, maxX - gelW) + pad)
    };
  }

  function computeLayout(gelCanvas, state, isCropMode = false) {
    const block = computePanelsBlock(gelCanvas, state, isCropMode);
    const lay = state.layout;
    let mTop, mBot, mLeft, mRight;

    if (lay.autoMargin) {
      const exact = computeExactAutoMargins(block, state);
      mTop = exact.mTop; mBot = exact.mBot; mLeft = exact.mLeft; mRight = exact.mRight;
    } else {
      mTop = Math.max(0, lay.marginTop || 0);
      mBot = Math.max(0, lay.marginBottom || 0);
      mLeft = Math.max(0, lay.marginLeft || 0);
      mRight = Math.max(0, lay.marginRight || 0);
    }

    const totalW = Math.round(block.blockW + mLeft + mRight);
    const totalH = Math.round(block.blockH + mTop + mBot);

    return {
      block,
      gelX: Math.round(mLeft),
      gelY: Math.round(mTop),
      gelW: Math.round(block.blockW),
      gelH: Math.round(block.blockH),
      mTop: Math.round(mTop),
      mBot: Math.round(mBot),
      mLeft: Math.round(mLeft),
      mRight: Math.round(mRight),
      totalW,
      totalH
    };
  }

  function drawCheckerboard(ctx, x, y, w, h, cell = 14) {
    ctx.save();
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = '#cbd5e1';
    for (let cy = 0; cy < h; cy += cell) {
      for (let cx = 0; cx < w; cx += cell) {
        if (((cx / cell) + (cy / cell)) % 2 === 0) {
          ctx.fillRect(x + cx, y + cy, Math.min(cell, w - cx), Math.min(cell, h - cy));
        }
      }
    }
    ctx.restore();
  }

  function renderFigure(ctx, gelCanvas, rawGelCanvas, state, opts = {}) {
    const isExport = !!opts.isExport;
    const isCropMode = !isExport && opts.tool === 'crop';
    const layout = computeLayout(gelCanvas, state, isCropMode);
    const { block, gelX, gelY, gelW, gelH, totalW, totalH } = layout;
    const fontFam = state.layout.fontFamily || 'Arial, Helvetica, sans-serif';
    const defaultTextColor = state.layout.textColor || (state.layout.bgColor === '#000000' ? '#ffffff' : '#111111');

    // 1. Canvas Background
    if (state.layout.bgColor === 'transparent') {
      if (!isExport) drawCheckerboard(ctx, 0, 0, totalW, totalH, 14);
    } else {
      ctx.fillStyle = state.layout.bgColor;
      ctx.fillRect(0, 0, totalW, totalH);
    }

    // 2. Render Gel Panel(s)
    if (!isExport && opts.compareRaw && rawGelCanvas && !isCropMode && !block.isCollage) {
      const splitPx = Math.round(gelW * (opts.compareSplit ?? 0.5));
      ctx.drawImage(gelCanvas, gelX, gelY, gelW, gelH);
      ctx.save();
      ctx.beginPath();
      ctx.rect(gelX, gelY, splitPx, gelH);
      ctx.clip();
      ctx.drawImage(rawGelCanvas, gelX, gelY, gelW, gelH);
      ctx.restore();

      ctx.save();
      ctx.strokeStyle = '#3b82f6';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(gelX + splitPx, gelY); ctx.lineTo(gelX + splitPx, gelY + gelH); ctx.stroke();
      ctx.fillStyle = 'rgba(15, 23, 42, 0.8)';
      ctx.fillRect(gelX + 8, gelY + 8, 52, 20);
      ctx.fillRect(gelX + gelW - 68, gelY + 8, 60, 20);
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 11px sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('RAW', gelX + 34, gelY + 18);
      ctx.fillText('EDITED', gelX + gelW - 38, gelY + 18);
      ctx.restore();
    } else {
      for (const p of block.rects) {
        const px = gelX + p.rx;
        const py = gelY + p.ry;
        ctx.drawImage(p.canvas, px, py, p.rw, p.rh);

        // Panel title (Multi-Channel Collage)
        if (block.showTitles && p.title && p.titleY !== null) {
          ctx.save();
          ctx.font = `bold ${block.titleFs}px ${fontFam}`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'bottom';
          // Use channel color on dark bg, or high-contrast color on light bg
          const titleCol = (p.isMerge || state.layout.bgColor === '#ffffff') ? defaultTextColor : p.color;
          ctx.fillStyle = titleCol;
          ctx.fillText(p.title, px + p.rw / 2, gelY + p.titleY);
          ctx.restore();
        }

        // Border per panel
        if (state.layout.borderWidth > 0 && !isCropMode) {
          ctx.save();
          ctx.strokeStyle = state.layout.borderColor;
          ctx.lineWidth = state.layout.borderWidth;
          const half = state.layout.borderWidth / 2;
          ctx.strokeRect(px - half, py - half, p.rw + state.layout.borderWidth, p.rh + state.layout.borderWidth);
          ctx.restore();
        }
      }
    }

    // Crop overlay
    if (isCropMode && opts.tempCrop) {
      const c = opts.tempCrop;
      const cx = gelX + c.x * gelW, cy = gelY + c.y * gelH;
      const cw = c.w * gelW, ch = c.h * gelH;
      ctx.save();
      ctx.fillStyle = 'rgba(0, 0, 0, 0.56)';
      ctx.fillRect(gelX, gelY, gelW, cy - gelY);
      ctx.fillRect(gelX, cy + ch, gelW, gelY + gelH - (cy + ch));
      ctx.fillRect(gelX, cy, cx - gelX, ch);
      ctx.fillRect(cx + cw, cy, gelX + gelW - (cx + cw), ch);
      ctx.strokeStyle = 'rgba(255,255,255,0.28)';
      ctx.lineWidth = 1;
      for (let i = 1; i <= 3; i++) {
        ctx.beginPath(); ctx.moveTo(cx, cy + (ch * i) / 4); ctx.lineTo(cx + cw, cy + (ch * i) / 4); ctx.stroke();
      }
      for (let i = 1; i <= 2; i++) {
        ctx.beginPath(); ctx.moveTo(cx + (cw * i) / 3, cy); ctx.lineTo(cx + (cw * i) / 3, cy + ch); ctx.stroke();
      }
      ctx.strokeStyle = '#3b82f6'; ctx.lineWidth = 2; ctx.strokeRect(cx, cy, cw, ch);
      const handles = [
        [cx, cy], [cx + cw / 2, cy], [cx + cw, cy],
        [cx, cy + ch / 2], [cx + cw, cy + ch / 2],
        [cx, cy + ch], [cx + cw / 2, cy + ch], [cx + cw, cy + ch]
      ];
      ctx.fillStyle = '#ffffff'; ctx.strokeStyle = '#2563eb'; ctx.lineWidth = 2;
      for (const [hx, hy] of handles) { ctx.fillRect(hx - 5, hy - 5, 10, 10); ctx.strokeRect(hx - 5, hy - 5, 10, 10); }
      ctx.restore();
      return layout;
    }

    // 3. Optional Straightening Grid
    if (!isExport && opts.showGrid) {
      ctx.save();
      ctx.strokeStyle = 'rgba(20, 184, 166, 0.55)';
      ctx.lineWidth = 1;
      ctx.setLineDash([5, 5]);
      const step = Math.max(32, gelH / 10);
      for (let gy = gelY + step; gy < gelY + gelH; gy += step) {
        ctx.beginPath(); ctx.moveTo(gelX, gy); ctx.lineTo(gelX + gelW, gy); ctx.stroke();
      }
      ctx.restore();
    }

    const laneXs = getLanePositions(state.lanes);
    const topPanels = block.mode === 'horizontal' ? block.rects : [block.rects[0]];
    const lanePos = state.lanes.position || 'belowMatrix';
    const hasMatrix = state.matrix.enabled && state.matrix.rows.length > 0;
    let topCursorY = gelY - 10;
    layout.matrixHitBoxes = [];

    const drawLaneGuides = () => {
      if (isExport || opts.tool !== 'lane') return;
      const tp0 = topPanels[0];
      ctx.save();
      ctx.strokeStyle = 'rgba(59, 130, 246, 0.55)';
      ctx.setLineDash([4, 4]); ctx.lineWidth = 1.2;
      for (let i = 0; i < state.lanes.count; i++) {
        const lx = gelX + tp0.rx + laneXs[i] * tp0.rw;
        ctx.beginPath(); ctx.moveTo(lx, gelY + tp0.ry); ctx.lineTo(lx, gelY + tp0.ry + tp0.rh); ctx.stroke();
        ctx.fillStyle = (i === 0 || i === state.lanes.count - 1) ? '#3b82f6' : '#14b8a6';
        ctx.beginPath(); ctx.arc(lx, gelY + tp0.ry + 8, 6, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#fff'; ctx.setLineDash([]); ctx.stroke();
        ctx.strokeStyle = 'rgba(59, 130, 246, 0.55)'; ctx.setLineDash([4, 4]);
      }
      ctx.restore();
    };

    const drawLanesBlock = (isBottom) => {
      if (!state.lanes.enabled) return;
      const fs = state.lanes.fontSize || 14;
      const weight = state.lanes.bold ? 'bold ' : '';
      const ang = isBottom ? 0 : (state.lanes.angle || 0);
      const targetPanels = isBottom ? (block.mode === 'horizontal' ? block.rects : [block.rects[block.rects.length - 1]]) : topPanels;
      const baseY = isBottom ? (gelY + gelH + 10) : topCursorY;
      ctx.save();
      ctx.font = `${weight}${fs}px ${fontFam}`;
      ctx.fillStyle = defaultTextColor;
      let maxHeightUsed = fs + 6;
      for (const tp of targetPanels) {
        for (let i = 0; i < state.lanes.count; i++) {
          const lbl = state.lanes.labels[i] ?? '';
          if (!lbl) continue;
          const lx = gelX + tp.rx + laneXs[i] * tp.rw;
          ctx.save();
          ctx.translate(lx, baseY);
          if (ang === 0) {
            ctx.textAlign = 'center';
            ctx.textBaseline = isBottom ? 'top' : 'bottom';
            ctx.fillText(lbl, 0, 0);
          } else {
            ctx.rotate((ang * Math.PI) / 180);
            ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
            ctx.fillText(lbl, 0, 0);
            const tw = ctx.measureText(lbl).width;
            const hUsed = Math.abs(Math.sin((ang * Math.PI) / 180)) * tw + fs * 0.8;
            if (hUsed > maxHeightUsed) maxHeightUsed = hUsed;
          }
          ctx.restore();
        }
      }
      ctx.restore();
      if (!isBottom) topCursorY -= (maxHeightUsed + 6);
    };

    const drawMatrixBlock = () => {
      if (!hasMatrix) return;
      const mfs = state.matrix.fontSize || 13;
      const rh = state.matrix.rowHeight || 22;
      const rows = state.matrix.rows;
      const titleAlign = state.matrix.titleAlign || 'right';

      ctx.save();
      ctx.font = `bold ${mfs}px ${fontFam}`;
      const maxTitleW = Math.max(24, ...rows.map(r => ctx.measureText(r.title || '').width));
      const titleLeftX = gelX - 12 - maxTitleW;

      // Optional bottom horizontal rule separating treatment matrix from gel/lanes
      if (state.matrix.showDivider) {
        ctx.strokeStyle = defaultTextColor;
        ctx.globalAlpha = 0.45;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(titleLeftX, topCursorY + 1);
        ctx.lineTo(gelX + gelW, topCursorY + 1);
        ctx.stroke();
        ctx.globalAlpha = 1;
        topCursorY -= 4;
      }

      ctx.fillStyle = defaultTextColor;
      ctx.textBaseline = 'middle';

      for (let ri = rows.length - 1; ri >= 0; ri--) {
        const row = rows[ri];
        const ry = topCursorY - rh / 2;

        // Subtle row separator line
        if (state.matrix.showRowLines && ri < rows.length - 1) {
          ctx.save();
          ctx.strokeStyle = defaultTextColor;
          ctx.globalAlpha = 0.16;
          ctx.lineWidth = 0.8;
          ctx.beginPath();
          ctx.moveTo(titleLeftX, topCursorY);
          ctx.lineTo(gelX + gelW, topCursorY);
          ctx.stroke();
          ctx.restore();
        }

        // Row treatment label on the left
        ctx.font = `bold ${mfs}px ${fontFam}`;
        if (titleAlign === 'left') {
          ctx.textAlign = 'left';
          ctx.fillText(row.title || '', titleLeftX, ry);
        } else {
          ctx.textAlign = 'right';
          ctx.fillText(row.title || '', gelX - 12, ry);
        }

        // Per-lane values (-, +, blank, or custom)
        ctx.textAlign = 'center';
        for (const tp of topPanels) {
          const laneStep = laneXs.length > 1 ? (laneXs[1] - laneXs[0]) * tp.rw : tp.rw * 0.25;
          const cellW = Math.max(20, Math.min(laneStep * 0.85, 56));
          for (let i = 0; i < state.lanes.count; i++) {
            const lx = gelX + tp.rx + laneXs[i] * tp.rw;
            const rawVal = (row.values && row.values[i] !== undefined) ? row.values[i] : '';
            const disp = formatMatrixCell(rawVal);

            // Store clickable hitbox for direct canvas toggle!
            if (!isExport && tp === topPanels[0]) {
              layout.matrixHitBoxes.push({ rowIdx: ri, laneIdx: i, x: lx - cellW / 2, y: ry - rh / 2, w: cellW, h: rh });
            }

            if (disp) {
              const isSym = disp === '+' || disp === '−';
              ctx.font = `${isSym ? 'bold ' : ''}${isSym ? mfs + 1 : mfs}px ${fontFam}`;
              ctx.fillText(disp, lx, ry);
            }
          }
        }
        topCursorY -= rh;
      }
      ctx.restore();
      topCursorY -= 5;
    };

    // 4 & 5. Render Lane Labels & Condition Matrix in chosen order
    drawLaneGuides();
    if (lanePos === 'bottom') {
      drawMatrixBlock();
      drawLanesBlock(true);
    } else if (lanePos === 'aboveMatrix') {
      drawMatrixBlock();
      drawLanesBlock(false);
    } else {
      drawLanesBlock(false);
      drawMatrixBlock();
    }

    // 6. Group Brackets
    if (state.brackets.length) {
      for (const tp of topPanels) {
        const laneStep = laneXs.length > 1 ? (laneXs[1] - laneXs[0]) * tp.rw : tp.rw * 0.2;
        const padHalf = Math.min(laneStep * 0.34, 24);
        for (const br of state.brackets) {
          const i0 = Math.max(0, Math.min(laneXs.length - 1, br.startLane));
          const i1 = Math.max(0, Math.min(laneXs.length - 1, br.endLane));
          const x0 = gelX + tp.rx + Math.min(laneXs[i0], laneXs[i1]) * tp.rw - padHalf;
          const x1 = gelX + tp.rx + Math.max(laneXs[i0], laneXs[i1]) * tp.rw + padHalf;
          const by = topCursorY - (br.rowLevel || 0) * 28;
          const col = br.color || defaultTextColor;
          const fs = br.fontSize || 12;
          ctx.save();
          ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = 1.6;
          ctx.beginPath(); ctx.moveTo(x0, by + 5); ctx.lineTo(x0, by); ctx.lineTo(x1, by); ctx.lineTo(x1, by + 5); ctx.stroke();
          ctx.font = `bold ${fs}px ${fontFam}`;
          ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
          ctx.fillText(br.label || '', (x0 + x1) / 2, by - 4);
          ctx.restore();
        }
      }
    }

    // 7. Marker Rulers
    const markerPanels = block.mode === 'vertical' ? block.rects : [block.rects[0]];
    for (const mk of state.markers) {
      const isRight = mk.side === 'right';
      const edgeX = isRight ? (gelX + gelW) : gelX;
      const tickLen = mk.tickLength || 7;
      const fs = mk.fontSize || 13;
      const col = mk.color || defaultTextColor;

      ctx.save();
      ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = 1.5;
      ctx.font = `bold ${fs}px ${fontFam}`;

      if (mk.showUnitHeader && mk.unit) {
        ctx.textAlign = isRight ? 'left' : 'right';
        ctx.textBaseline = 'bottom';
        ctx.fillText(`(${mk.unit})`, isRight ? edgeX + tickLen + 5 : edgeX - tickLen - 5, gelY + markerPanels[0].ry - 6);
      }

      ctx.textBaseline = 'middle';
      ctx.textAlign = isRight ? 'left' : 'right';

      for (const mp of markerPanels) {
        for (const b of mk.bands) {
          const by = gelY + mp.ry + b.y * mp.rh;
          const tx = isRight ? edgeX + tickLen : edgeX - tickLen;
          ctx.beginPath(); ctx.moveTo(edgeX, by); ctx.lineTo(tx, by); ctx.stroke();
          ctx.fillText(b.label || String(b.value), isRight ? tx + 5 : tx - 5, by);
          if (!isExport && (opts.tool === 'marker' || opts.tool === 'select')) {
            ctx.save();
            ctx.fillStyle = 'rgba(20, 184, 166, 0.25)';
            ctx.beginPath(); ctx.arc(tx, by, 4, 0, Math.PI * 2); ctx.fill();
            ctx.restore();
          }
        }
      }
      ctx.restore();
    }

    // Alignment hairline during Marker Drag
    if (!isExport && opts.activeDragGuideY !== null && opts.activeDragGuideY !== undefined) {
      const mp0 = markerPanels[0];
      const gy = gelY + mp0.ry + opts.activeDragGuideY * mp0.rh;
      ctx.save();
      ctx.strokeStyle = '#14b8a6'; ctx.lineWidth = 1.25; ctx.setLineDash([6, 4]);
      ctx.beginPath(); ctx.moveTo(gelX - 18, gy); ctx.lineTo(gelX + gelW + 18, gy); ctx.stroke();
      ctx.restore();
    }

    // 8. Free Annotations
    for (const an of state.annotations) {
      drawAnnotation(ctx, an, layout, fontFam, !isExport && an.id === opts.selectedAnnoId);
    }

    // 9. Analysis Overlays (editor only)
    if (!isExport) {
      const p0 = block.rects[0];
      for (const m of (state.analysis.measurements || [])) {
        const mx = gelX + p0.rx + m.x * p0.rw;
        const my = gelY + p0.ry + m.y * p0.rh;
        ctx.save();
        ctx.strokeStyle = '#14b8a6'; ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.moveTo(mx - 7, my); ctx.lineTo(mx + 7, my); ctx.moveTo(mx, my - 7); ctx.lineTo(mx, my + 7); ctx.stroke();
        const tag = GelAnalysis.formatSize(m.size, m.unit);
        ctx.font = `bold 11px ${fontFam}`;
        const tw = ctx.measureText(tag).width + 8;
        ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
        ctx.fillRect(mx + 6, my - 18, tw, 16);
        ctx.fillStyle = '#2dd4bf';
        ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
        ctx.fillText(tag, mx + 10, my - 10);
        ctx.restore();
      }
      (state.analysis.rois || []).forEach((roi, idx) => {
        const rx = gelX + p0.rx + roi.x * p0.rw, ry = gelY + p0.ry + roi.y * p0.rh;
        const rw = roi.w * p0.rw, rh = roi.h * p0.rh;
        const isSel = roi.id === opts.selectedRoiId;
        ctx.save();
        ctx.strokeStyle = isSel ? '#3b82f6' : '#f59e0b';
        ctx.lineWidth = isSel ? 2.2 : 1.5; ctx.setLineDash([4, 2]);
        ctx.strokeRect(rx, ry, rw, rh);
        ctx.setLineDash([]);
        ctx.fillStyle = isSel ? 'rgba(59,130,246,0.14)' : 'rgba(245,158,11,0.08)';
        ctx.fillRect(rx, ry, rw, rh);
        const lbl = `${roi.label || ('#' + (idx + 1))} (${(roi.relative || 0).toFixed(2)})`;
        ctx.font = 'bold 10.5px monospace';
        const tw = ctx.measureText(lbl).width + 8;
        ctx.fillStyle = isSel ? '#2563eb' : '#d97706';
        ctx.fillRect(rx, ry - 15, tw, 15);
        ctx.fillStyle = '#fff'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
        ctx.fillText(lbl, rx + 4, ry - 7.5);
        ctx.restore();
      });
    }

    return layout;
  }

  function drawAnnotation(ctx, an, layout, fontFam, isSelected) {
    const { gelX, gelY, gelW, gelH } = layout;
    const x1 = gelX + an.x * gelW, y1 = gelY + an.y * gelH;
    const x2 = gelX + (an.x2 ?? an.x) * gelW, y2 = gelY + (an.y2 ?? an.y) * gelH;
    const col = an.color || '#ef4444';
    const sw = an.strokeWidth || 2;

    ctx.save();
    ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = sw;
    if (an.dashed) ctx.setLineDash([6, 4]);

    if (an.type === 'arrow') {
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
      ctx.setLineDash([]);
      const ang = Math.atan2(y2 - y1, x2 - x1);
      const head = 8 + sw * 2;
      ctx.beginPath();
      ctx.moveTo(x2, y2);
      ctx.lineTo(x2 - head * Math.cos(ang - 0.45), y2 - head * Math.sin(ang - 0.45));
      ctx.lineTo(x2 - head * Math.cos(ang + 0.45), y2 - head * Math.sin(ang + 0.45));
      ctx.closePath(); ctx.fill();
    } else if (an.type === 'triangle') {
      const sz = 7 + sw * 2.2;
      const dir = an.dir || 'right';
      ctx.beginPath();
      if (dir === 'right') { ctx.moveTo(x1 + sz, y1); ctx.lineTo(x1 - sz * 0.7, y1 - sz * 0.7); ctx.lineTo(x1 - sz * 0.7, y1 + sz * 0.7); }
      else if (dir === 'left') { ctx.moveTo(x1 - sz, y1); ctx.lineTo(x1 + sz * 0.7, y1 - sz * 0.7); ctx.lineTo(x1 + sz * 0.7, y1 + sz * 0.7); }
      else if (dir === 'down') { ctx.moveTo(x1, y1 + sz); ctx.lineTo(x1 - sz * 0.7, y1 - sz * 0.7); ctx.lineTo(x1 + sz * 0.7, y1 - sz * 0.7); }
      else { ctx.moveTo(x1, y1 - sz); ctx.lineTo(x1 - sz * 0.7, y1 + sz * 0.7); ctx.lineTo(x1 + sz * 0.7, y1 + sz * 0.7); }
      ctx.closePath(); ctx.fill();
    } else if (an.type === 'pointer') {
      const py = y1;
      const onRight = x2 >= x1;
      const tipX = onRight ? Math.min(x1, x2) : Math.max(x1, x2);
      const tailX = onRight ? Math.max(x2, gelX + gelW + 14) : Math.min(x2, gelX - 14);
      ctx.beginPath(); ctx.moveTo(tailX, py); ctx.lineTo(tipX, py); ctx.stroke();
      const hs = 5 + sw, sign = onRight ? 1 : -1;
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.moveTo(tipX, py); ctx.lineTo(tipX + sign * hs, py - hs * 0.6); ctx.lineTo(tipX + sign * hs, py + hs * 0.6);
      ctx.closePath(); ctx.fill();
      const fs = an.fontSize || 13;
      ctx.font = `${an.bold ? 'bold ' : ''}${fs}px ${fontFam}`;
      ctx.textAlign = onRight ? 'left' : 'right'; ctx.textBaseline = 'middle';
      ctx.fillText(an.text || 'Target', tailX + (onRight ? 6 : -6), py);
    } else if (an.type === 'rect') {
      ctx.strokeRect(Math.min(x1, x2), Math.min(y1, y2), Math.abs(x2 - x1), Math.abs(y2 - y1));
    } else if (an.type === 'text') {
      const fs = an.fontSize || 15;
      ctx.font = `${an.bold ? 'bold ' : ''}${fs}px ${fontFam}`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(an.text || 'Label', x1, y1);
    }

    if (isSelected) {
      ctx.setLineDash([3, 3]); ctx.strokeStyle = '#3b82f6'; ctx.lineWidth = 1.5;
      if (an.type === 'arrow' || an.type === 'rect' || an.type === 'pointer') {
        const y2eff = an.type === 'pointer' ? y1 : y2;
        ctx.strokeRect(Math.min(x1, x2) - 6, Math.min(y1, y2eff) - 10, Math.max(24, Math.abs(x2 - x1) + 12), Math.max(20, Math.abs(y2eff - y1) + 20));
        ctx.setLineDash([]); ctx.fillStyle = '#ffffff';
        ctx.beginPath(); ctx.arc(x1, y1, 4.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.beginPath(); ctx.arc(x2, y2eff, 4.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      } else {
        ctx.strokeRect(x1 - 24, y1 - 14, 48, 28);
      }
    }
    ctx.restore();
  }

  return { computeLayout, computePanelsBlock, computeExactAutoMargins, renderFigure, measureTextW };
})();
