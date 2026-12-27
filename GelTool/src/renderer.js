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

  // Build active panel list (WB Multi-Blot Stack, Multi-Channel Fluorescence Collage, or Single Gel)
  function getPanelDescriptors(gelCanvas, state, isCropMode = false) {
    const wb = state.wbStack;
    if (!isCropMode && wb && wb.enabled && Array.isArray(wb.panels) && wb.panels.length > 0) {
      const panels = ImagePipeline.getWbPanels();
      if (panels && panels.length > 0) {
        return { isCollage: true, mode: 'wbStack', panels };
      }
    }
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
      panels: [{
        id: 'main', title: '', color: '#ffffff', canvas: gelCanvas, isMerge: false,
        markerRef: state.markerRef || null,
        markerRefCanvas: (typeof ImagePipeline.getMainMarkerRefCanvas === 'function') ? ImagePipeline.getMainMarkerRefCanvas() : null
      }]
    };
  }

  // Compute exact pixel rects for every panel inside the gel block (relative to gelX, gelY)
  function computePanelsBlock(gelCanvas, state, isCropMode = false) {
    const desc = getPanelDescriptors(gelCanvas, state, isCropMode);
    const panels = desc.panels;
    const rects = [];

    if (desc.mode === 'wbStack') {
      const wb = state.wbStack;
      const uW = Math.max(160, Math.min(1200, wb.targetWidth || 460));
      const gap = Math.max(0, wb.gap ?? 18);
      const titlePos = wb.titlePos || 'bottom';
      const titleFs = wb.titleFontSize || 15;
      const titleBold = !!wb.titleBold;
      const showTitles = titlePos !== 'none';
      const topH = (showTitles && titlePos === 'top') ? (titleFs + 8) : 0;
      const botH = (showTitles && titlePos === 'bottom') ? (titleFs + 10) : 0;
      const tOffX = wb.titleOffsetX || 0;
      const tOffY = wb.titleOffsetY || 0;

      let cursorY = 0;
      panels.forEach((p, idx) => {
        const aspect = p.canvas.height / Math.max(1, p.canvas.width);
        const rh = Math.max(24, Math.round(uW * aspect));
        const ry = cursorY + topH;
        let titleX = uW / 2, titleY = null, titleAlign = 'center', titleBaseline = 'bottom';
        if (showTitles && p.title) {
          if (titlePos === 'bottom') {
            titleX = uW / 2 + tOffX; titleY = ry + rh + 6 + tOffY; titleAlign = 'center'; titleBaseline = 'top';
          } else if (titlePos === 'top') {
            titleX = uW / 2 + tOffX; titleY = ry - 5 + tOffY; titleAlign = 'center'; titleBaseline = 'bottom';
          } else if (titlePos === 'left') {
            titleX = -12 + tOffX; titleY = ry + rh / 2 + tOffY; titleAlign = 'right'; titleBaseline = 'middle';
          } else if (titlePos === 'right') {
            titleX = uW + 12 + tOffX; titleY = ry + rh / 2 + tOffY; titleAlign = 'left'; titleBaseline = 'middle';
          }
        }
        rects.push({
          ...p,
          rx: 0, ry, rw: uW, rh,
          titleX, titleY, titleAlign, titleBaseline,
          isWbPanel: true,
          panelMarkers: p.markers || []
        });
        cursorY = ry + rh + botH + (idx < panels.length - 1 ? gap : 0);
      });

      return {
        isCollage: true,
        mode: 'wbStack',
        showTitles,
        titlePos,
        titleFs,
        titleBold,
        titleBarH: topH,
        panelW: uW,
        panelH: rects[0] ? rects[0].rh : 120,
        blockW: uW,
        blockH: Math.max(40, cursorY),
        rects
      };
    }

    const mc = state.multichannel;
    const gap = desc.isCollage ? (mc.gap ?? 18) : 0;
    const showTitles = desc.isCollage && mc.showTitles;
    const titleFs = mc.titleFontSize || 13;
    const titleBarH = showTitles ? (titleFs + 10) : 0;

    const pW = panels[0].canvas.width;
    const pH = panels[0].canvas.height;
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
      titleBold: true,
      titleBarH,
      panelW: pW,
      panelH: pH,
      blockW,
      blockH,
      rects
    };
  }

  function drawMarkerRefOverlay(ctx, refCanvas, mr, px, py, pw, ph, isExport) {
    if (!refCanvas || !mr || !mr.enabled) return;
    if (isExport && mr.hideOnExport !== false) return;
    ctx.save();
    ctx.beginPath();
    ctx.rect(px, py, pw, ph);
    ctx.clip();
    ctx.globalAlpha = Math.max(0, Math.min(1, mr.opacity ?? 0.45));
    ctx.globalCompositeOperation = mr.blend || 'multiply';
    ctx.drawImage(refCanvas, px + (mr.offsetX || 0), py + (mr.offsetY || 0), pw, ph);
    ctx.restore();
  }

  function compositePanelWithMarkerRef(p, isExport) {
    const mr = p.markerRef;
    const refCvs = p.markerRefCanvas;
    if (!refCvs || !mr || !mr.enabled || (isExport && mr.hideOnExport !== false)) {
      return p.canvas;
    }
    const out = document.createElement('canvas');
    out.width = p.canvas.width;
    out.height = p.canvas.height;
    const octx = out.getContext('2d');
    octx.drawImage(p.canvas, 0, 0);
    const sx = p.canvas.width / Math.max(1, p.rw || p.canvas.width);
    const sy = p.canvas.height / Math.max(1, p.rh || p.canvas.height);
    octx.save();
    octx.globalAlpha = Math.max(0, Math.min(1, mr.opacity ?? 0.45));
    octx.globalCompositeOperation = mr.blend || 'multiply';
    octx.drawImage(refCvs, (mr.offsetX || 0) * sx, (mr.offsetY || 0) * sy, out.width, out.height);
    octx.restore();
    return out;
  }

  function resolvePointerGeom(an, gelX, gelY, gelW, gelH) {
    const x1 = gelX + an.x * gelW;
    const y1 = gelY + an.y * gelH;
    const x2 = gelX + (an.x2 ?? (an.x + 0.15)) * gelW;
    const rawY2 = gelY + (an.y2 ?? an.y) * gelH;
    const y2 = Math.abs(rawY2 - y1) < 4 ? y1 : rawY2;
    const onRight = x2 >= x1;
    return { tipX: x1, tipY: y1, tailX: x2, tailY: y2, onRight };
  }

  // Fit matrix cell text cleanly within lane width so long numbers/Chinese labels never overlap
  function fitCellFontSize(text, baseFs, bold, maxW, fontFam) {
    if (!text || !maxW || maxW <= 0) return baseFs;
    const w0 = measureTextW(text, `${bold ? 'bold ' : ''}${baseFs}px ${fontFam}`);
    if (w0 <= maxW) return baseFs;
    return Math.max(8, Math.floor((baseFs * maxW / w0) * 10) / 10);
  }

  // Compute exact vector polygon points for a Concentration / Time Wedge row (◢ or ◣)
  function computeWedgeGeom(row, tp, laneXs, gelX, ry, rh) {
    const n = laneXs.length;
    if (!n) return null;
    const i0 = Math.max(0, Math.min(n - 1, Number(row.wedgeStart ?? 0)));
    const i1 = Math.max(0, Math.min(n - 1, Number(row.wedgeEnd ?? (n - 1))));
    const lo = Math.min(i0, i1), hi = Math.max(i0, i1);
    const laneStep = n > 1 ? Math.abs(laneXs[Math.min(n - 1, lo + 1)] - laneXs[lo]) * tp.rw : tp.rw * 0.25;
    const padHalf = Math.min(laneStep * 0.34, 22);
    const x0 = gelX + tp.rx + Math.min(laneXs[lo], laneXs[hi]) * tp.rw - padHalf;
    const x1 = gelX + tp.rx + Math.max(laneXs[lo], laneXs[hi]) * tp.rw + padHalf;
    const triH = Math.max(7, Math.min(rh * 0.58, 15));
    const yBot = ry + triH * 0.48;
    const yTop = ry - triH * 0.52;
    const isDesc = row.wedgeDir === 'desc';
    const pts = isDesc
      ? [[x0, yTop], [x1, yBot], [x0, yBot]]
      : [[x0, yBot], [x1, yTop], [x1, yBot]];
    return { x0, x1, yTop, yBot, pts, outline: row.wedgeStyle === 'outline' };
  }

  // Prevent left-side Marker unit header (e.g. "kDa") from overlapping the bottom row title of Treatment Matrix
  function getTopCursorStartOffset(block, state) {
    const hasMatrix = state.matrix.enabled && state.matrix.rows.length > 0;
    const lanePos = state.lanes.position || 'belowMatrix';
    if (!hasMatrix || (state.lanes.enabled && lanePos === 'belowMatrix')) return 10;
    const topMks = block.mode === 'wbStack'
      ? (block.rects[0]?.panelMarkers || [])
      : (state.markers || []);
    let maxLeftUnitFs = 0;
    for (const mk of topMks) {
      if (mk.side !== 'right' && mk.showUnitHeader && mk.unit) {
        maxLeftUnitFs = Math.max(maxLeftUnitFs, mk.fontSize || 13);
      }
    }
    return maxLeftUnitFs > 0 ? (10 + maxLeftUnitFs + 5) : 10;
  }

  // Compute exact unclipped margins by measuring EVERY rendered text & annotation bounding box!
  function computeExactAutoMargins(block, state) {
    const gelW = block.blockW;
    const gelH = block.blockH;
    const pad = Math.max(0, state.layout.extraPadding ?? 16);
    const fontFam = resolveRenderFont(state.layout.fontFamily);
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

    // Multi-channel / WB Stack panel titles
    if (block.showTitles) {
      if (block.mode === 'wbStack') {
        const tFont = `${block.titleBold ? 'bold ' : ''}${block.titleFs}px ${fontFam}`;
        for (const p of block.rects) {
          if (!p.title || p.titleY === null) continue;
          const tw = measureTextW(p.title, tFont);
          if (p.titleAlign === 'right') expand(p.titleX - tw - 4, p.titleY - block.titleFs * 0.65, p.titleX + 2, p.titleY + block.titleFs * 0.65);
          else if (p.titleAlign === 'left') expand(p.titleX - 2, p.titleY - block.titleFs * 0.65, p.titleX + tw + 4, p.titleY + block.titleFs * 0.65);
          else if (p.titleBaseline === 'top') expand(p.titleX - tw / 2, p.titleY, p.titleX + tw / 2, p.titleY + block.titleFs + 4);
          else expand(p.titleX - tw / 2, p.titleY - block.titleFs - 4, p.titleX + tw / 2, p.titleY + 2);
        }
      } else {
        const mcOffY = state.multichannel?.titleOffsetY || 0;
        const tFont = `bold ${block.titleFs}px ${fontFam}`;
        for (const p of block.rects) {
          if (!p.title || p.titleY === null) continue;
          const tw = measureTextW(p.title, tFont);
          const cx = p.rx + p.rw / 2;
          const ty = p.titleY + mcOffY;
          expand(cx - tw / 2, ty - block.titleFs - 2, cx + tw / 2, ty + 2);
        }
      }
    }

    const topPanels = block.mode === 'horizontal'
      ? block.rects
      : [block.rects[0]];

    const lanePos = state.lanes.position || 'belowMatrix';
    const hasMatrix = state.matrix.enabled && state.matrix.rows.length > 0;
    let topCursorY = -getTopCursorStartOffset(block, state);

    const expandLanesBlock = (isBottom) => {
      if (!state.lanes.enabled) return;
      const fs = state.lanes.fontSize || 14;
      const weight = state.lanes.bold ? 'bold ' : '';
      const fontSpec = `${weight}${fs}px ${fontFam}`;
      const ang = isBottom ? 0 : (state.lanes.angle || 0);
      const rad = (ang * Math.PI) / 180;
      const laneOffY = state.lanes.offsetY || 0;
      const perOff = state.lanes.labelOffsets || {};
      let maxHUsed = fs + 6;
      const targetPanels = isBottom ? (block.mode === 'horizontal' ? block.rects : [block.rects[block.rects.length - 1]]) : topPanels;
      const baseY = (isBottom ? (gelH + 12) : topCursorY) + laneOffY;

      for (const tp of targetPanels) {
        for (let i = 0; i < state.lanes.count; i++) {
          const lbl = state.lanes.labels[i] ?? '';
          if (!lbl) continue;
          const po = perOff[i] || { dx: 0, dy: 0 };
          const tw = measureTextW(lbl, fontSpec);
          const lx = tp.rx + laneXs[i] * tp.rw + (po.dx || 0);
          const ly = baseY + (po.dy || 0);
          if (ang === 0 || isBottom) {
            if (isBottom) expand(lx - tw / 2, ly, lx + tw / 2, ly + fs + 4);
            else expand(lx - tw / 2, ly - fs - 2, lx + tw / 2, ly);
          } else {
            const dx = Math.cos(rad) * tw;
            const dy = Math.sin(rad) * tw;
            const hUsed = Math.abs(dy) + fs * 0.9;
            if (hUsed > maxHUsed) maxHUsed = hUsed;
            expand(
              Math.min(lx, lx + dx) - fs * 0.4,
              Math.min(ly, ly + dy) - fs * 0.6,
              Math.max(lx, lx + dx) + fs * 0.4,
              ly + fs * 0.4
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
      const mxOffY = state.matrix.offsetY || 0;
      const mxTitleOffX = state.matrix.titleOffsetX || 0;
      const titleFont = `bold ${mfs}px ${fontFam}`;
      const valFont = `${mfs}px ${fontFam}`;
      const rows = state.matrix.rows;
      if (state.matrix.showDivider) topCursorY -= 4;
      for (let ri = rows.length - 1; ri >= 0; ri--) {
        const row = rows[ri];
        const ry = topCursorY - rh / 2 + mxOffY;
        const tw = measureTextW(row.title || '', titleFont);
        expand(-12 + mxTitleOffX - tw - 6, ry - rh / 2, Math.max(0, mxTitleOffX), ry + rh / 2);
        if (row.type === 'wedge') {
          for (const tp of topPanels) {
            const wg = computeWedgeGeom(row, tp, laneXs, 0, ry, rh);
            if (wg) expand(wg.x0 - 2, ry - rh / 2, wg.x1 + 2, ry + rh / 2);
          }
        } else {
          for (const tp of topPanels) {
            const laneStep = laneXs.length > 1 ? Math.abs(laneXs[1] - laneXs[0]) * tp.rw : tp.rw * 0.25;
            const maxCellW = Math.max(24, laneStep * 0.92);
            for (let i = 0; i < state.lanes.count; i++) {
              const val = formatMatrixCell(row.values ? row.values[i] : '');
              if (!val) continue;
              const isSym = val === '+' || val === '−';
              const effFs = fitCellFontSize(val, isSym ? mfs + 1 : mfs, isSym, maxCellW, fontFam);
              const vw = measureTextW(val, `${isSym ? 'bold ' : ''}${effFs}px ${fontFam}`);
              const lx = tp.rx + laneXs[i] * tp.rw;
              expand(lx - vw / 2, ry - rh / 2, lx + vw / 2, ry + rh / 2);
            }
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
          const bxOff = br.offsetX || 0;
          const byOff = br.offsetY || 0;
          const x0 = tp.rx + Math.min(laneXs[i0], laneXs[i1]) * tp.rw - padHalf + bxOff;
          const x1 = tp.rx + Math.max(laneXs[i0], laneXs[i1]) * tp.rw + padHalf + bxOff;
          const by = topCursorY - (br.rowLevel || 0) * 28 + byOff;
          const fs = br.fontSize || 12;
          const lw = measureTextW(br.label || '', `bold ${fs}px ${fontFam}`);
          const cx = (x0 + x1) / 2;
          expand(Math.min(x0, cx - lw / 2), by - fs - 6, Math.max(x1, cx + lw / 2), by + 6);
        }
      }
    }

    // 4. Marker Rulers (Left / Right) — per-panel in WB Stack mode, or shared in single/MC mode
    const expandMarkerList = (mkList, panelsForMk, showUnitAllowed) => {
      for (const mk of mkList) {
        const isRight = mk.side === 'right';
        const sign = isRight ? 1 : -1;
        const edgeX = (isRight ? gelW : 0) + sign * (mk.offsetX || 0);
        const tickLen = mk.tickLength || 7;
        const fs = mk.fontSize || 13;
        const fontSpec = `bold ${fs}px ${fontFam}`;

        if (showUnitAllowed && mk.showUnitHeader && mk.unit) {
          const unitTxt = block.mode === 'wbStack' ? mk.unit : `(${mk.unit})`;
          const uw = measureTextW(unitTxt, fontSpec);
          const ux = (isRight ? edgeX + tickLen + 5 : edgeX - tickLen - 5) + (mk.unitOffsetX || 0);
          const uy = panelsForMk[0].ry - 6 + (mk.unitOffsetY || 0);
          if (isRight) expand(Math.min(edgeX, ux), uy - fs - 4, ux + uw + 4, uy + 4);
          else expand(ux - uw - 4, uy - fs - 4, Math.max(edgeX, ux), uy + 4);
        }

        for (const mp of panelsForMk) {
          for (const b of mk.bands) {
            if (b.y < -0.005 || b.y > 1.005) continue;
            const by = mp.ry + b.y * mp.rh;
            const bwTxt = measureTextW(b.label || String(b.value), fontSpec);
            if (isRight) expand(Math.min(gelW, edgeX), by - fs * 0.65, edgeX + tickLen + 5 + bwTxt + 4, by + fs * 0.65);
            else expand(edgeX - tickLen - 5 - bwTxt - 4, by - fs * 0.65, Math.max(0, edgeX), by + fs * 0.65);
          }
        }
      }
    };

    if (block.mode === 'wbStack') {
      const unitShownSide = { left: false, right: false };
      const topOnly = state.wbStack.unitTopOnly !== false;
      for (const mp of block.rects) {
        const mks = mp.panelMarkers || [];
        for (const mk of mks) {
          const allowUnit = !topOnly || !unitShownSide[mk.side || 'left'];
          expandMarkerList([mk], [mp], allowUnit);
          if (allowUnit && mk.showUnitHeader && mk.unit) unitShownSide[mk.side || 'left'] = true;
        }
      }
    } else {
      const markerPanels = block.mode === 'vertical' ? block.rects : [block.rects[0]];
      expandMarkerList(state.markers, markerPanels, true);
    }

    // 5. ALL Free Annotations (never clip arrows, text, pointers, triangles, boxes!)
    for (const an of state.annotations) {
      const sw = an.strokeWidth || 2;
      if (an.type === 'pointer') {
        const pg = resolvePointerGeom(an, 0, 0, gelW, gelH);
        const fs = an.fontSize || 13;
        const tw = measureTextW(an.text || 'Target', `${an.bold ? 'bold ' : ''}${fs}px ${fontFam}`);
        const minPy = Math.min(pg.tipY, pg.tailY) - fs * 0.75;
        const maxPy = Math.max(pg.tipY, pg.tailY) + fs * 0.75;
        if (pg.onRight) expand(Math.min(pg.tipX, pg.tailX) - 6, minPy, pg.tailX + 6 + tw + 6, maxPy);
        else expand(pg.tailX - 6 - tw - 6, minPy, Math.max(pg.tipX, pg.tailX) + 6, maxPy);
      } else {
        const x1 = an.x * gelW, y1 = an.y * gelH;
        const x2 = (an.x2 ?? an.x) * gelW, y2 = (an.y2 ?? an.y) * gelH;
        if (an.type === 'text') {
          const fs = an.fontSize || 15;
          const tw = measureTextW(an.text || 'Label', `${an.bold ? 'bold ' : ''}${fs}px ${fontFam}`);
          expand(x1 - tw / 2 - 4, y1 - fs * 0.7, x1 + tw / 2 + 4, y1 + fs * 0.7);
        } else if (an.type === 'triangle') {
          const sz = 7 + sw * 2.2 + 4;
          expand(x1 - sz, y1 - sz, x1 + sz, y1 + sz);
        } else {
          const padA = sw + 10;
          expand(Math.min(x1, x2) - padA, Math.min(y1, y2) - padA, Math.max(x1, x2) + padA, Math.max(y1, y2) + padA);
        }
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
    const fontFam = resolveRenderFont(state.layout.fontFamily);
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
      layout.wbPanelHitBoxes = [];
      layout.wbTitleHitBoxes = [];
      for (const p of block.rects) {
        const px = gelX + p.rx;
        const py = gelY + p.ry;
        ctx.drawImage(p.canvas, px, py, p.rw, p.rh);

        // Marker Reference Photo Overlay (Feature 1 — auto-hidden on export unless unchecked!)
        drawMarkerRefOverlay(ctx, p.markerRefCanvas, p.markerRef, px, py, p.rw, p.rh, isExport);

        // Panel title (WB Stack OR Multi-Channel Collage)
        if (block.showTitles && p.title && p.titleY !== null) {
          if (block.mode === 'wbStack') {
            const tx = gelX + p.titleX;
            const ty = gelY + p.titleY;
            ctx.save();
            ctx.font = `${block.titleBold ? 'bold ' : ''}${block.titleFs}px ${fontFam}`;
            ctx.textAlign = p.titleAlign || 'center';
            ctx.textBaseline = p.titleBaseline || 'top';
            ctx.fillStyle = defaultTextColor;
            ctx.fillText(p.title, tx, ty);
            if (!isExport) {
              const tw = ctx.measureText(p.title).width;
              const hx = p.titleAlign === 'right' ? (tx - tw - 4) : (p.titleAlign === 'left' ? (tx - 4) : (tx - tw / 2 - 4));
              const hy = p.titleBaseline === 'top' ? (ty - 2) : (p.titleBaseline === 'bottom' ? (ty - block.titleFs - 2) : (ty - block.titleFs * 0.65));
              layout.wbTitleHitBoxes.push({ panelId: p.id, x: hx, y: hy, w: tw + 8, h: block.titleFs + 6 });
            }
            ctx.restore();
          } else {
            const mcOffY = state.multichannel?.titleOffsetY || 0;
            const titleDrawY = gelY + p.titleY + mcOffY;
            ctx.save();
            ctx.font = `bold ${block.titleFs}px ${fontFam}`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'bottom';
            const titleCol = (p.isMerge || state.layout.bgColor === '#ffffff') ? defaultTextColor : p.color;
            ctx.fillStyle = titleCol;
            ctx.fillText(p.title, px + p.rw / 2, titleDrawY);
            if (!isExport) {
              const tw = ctx.measureText(p.title).width;
              if (!layout.mcTitleHitBoxes) layout.mcTitleHitBoxes = [];
              layout.mcTitleHitBoxes.push({
                panel: p, chId: p.id, isMerge: !!p.isMerge,
                x: px + p.rw / 2 - tw / 2 - 5, y: titleDrawY - block.titleFs - 3,
                w: tw + 10, h: block.titleFs + 6
              });
            }
            ctx.restore();
          }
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

        // Active WB panel indicator (editor-only subtle outline + hitbox!)
        if (!isExport && block.mode === 'wbStack') {
          layout.wbPanelHitBoxes.push({ panelId: p.id, x: px, y: py, w: p.rw, h: p.rh });
          if (p.id === state.wbStack.activePanelId) {
            ctx.save();
            ctx.strokeStyle = 'rgba(59, 130, 246, 0.78)';
            ctx.lineWidth = 2;
            ctx.setLineDash([5, 3]);
            ctx.strokeRect(px - 3, py - 3, p.rw + 6, p.rh + 6);
            ctx.restore();
          }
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
    let topCursorY = gelY - getTopCursorStartOffset(block, state);
    layout.laneHitBoxes = [];
    layout.matrixHitBoxes = [];
    layout.matrixTitleHitBoxes = [];
    layout.bracketHitBoxes = [];
    layout.markerUnitHitBoxes = [];
    layout.subBandHandleHitBoxes = [];
    if (!layout.mcTitleHitBoxes) layout.mcTitleHitBoxes = [];

    const drawLaneGuides = () => {
      const dragIdx = opts.activeDragLaneIdx;
      const draggingLane = (dragIdx !== null && dragIdx !== undefined);
      const showAll = !isExport && (opts.tool === 'lane' || state.lanes.showGuides || draggingLane);
      if (!showAll || (!state.lanes.enabled && !state.matrix.enabled)) return;
      const tp0 = topPanels[0];
      ctx.save();
      for (let i = 0; i < state.lanes.count; i++) {
        const isActiveLane = draggingLane && (dragIdx === -1 || dragIdx === i);
        const lx = gelX + tp0.rx + laneXs[i] * tp0.rw;
        ctx.strokeStyle = isActiveLane ? '#14b8a6' : 'rgba(59, 130, 246, 0.55)';
        ctx.lineWidth = isActiveLane ? 1.8 : 1.15;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(lx, gelY + tp0.ry - 14);
        ctx.lineTo(lx, gelY + tp0.ry + tp0.rh);
        ctx.stroke();

        if (opts.tool === 'lane' || state.lanes.showGuides || isActiveLane) {
          ctx.setLineDash([]);
          ctx.fillStyle = isActiveLane ? '#14b8a6' : (state.lanes.alignMode === 'all' ? '#8b5cf6' : '#3b82f6');
          ctx.beginPath();
          ctx.arc(lx, gelY + tp0.ry + 8, isActiveLane ? 6.5 : 5, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1.4;
          ctx.stroke();
        }
      }
      ctx.restore();
    };

    const drawLanesBlock = (isBottom) => {
      if (!state.lanes.enabled) return;
      const fs = state.lanes.fontSize || 14;
      const weight = state.lanes.bold ? 'bold ' : '';
      const ang = isBottom ? 0 : (state.lanes.angle || 0);
      const rad = (ang * Math.PI) / 180;
      const laneOffY = state.lanes.offsetY || 0;
      const perOff = state.lanes.labelOffsets || {};
      const targetPanels = isBottom ? (block.mode === 'horizontal' ? block.rects : [block.rects[block.rects.length - 1]]) : topPanels;
      const baseY = (isBottom ? (gelY + gelH + 10) : topCursorY) + laneOffY;
      ctx.save();
      ctx.font = `${weight}${fs}px ${fontFam}`;
      ctx.fillStyle = defaultTextColor;
      let maxHeightUsed = fs + 6;
      for (const tp of targetPanels) {
        for (let i = 0; i < state.lanes.count; i++) {
          const lbl = state.lanes.labels[i] ?? '';
          if (!lbl) continue;
          const po = perOff[i] || { dx: 0, dy: 0 };
          const lx = gelX + tp.rx + laneXs[i] * tp.rw + (po.dx || 0);
          const ly = baseY + (po.dy || 0);
          const tw = ctx.measureText(lbl).width;

          ctx.save();
          ctx.translate(lx, ly);
          if (ang === 0) {
            ctx.textAlign = 'center';
            ctx.textBaseline = isBottom ? 'top' : 'bottom';
            ctx.fillText(lbl, 0, 0);
            if (!isExport) {
              const bx = lx - Math.max(12, tw / 2) - 4;
              const by = isBottom ? (ly - 2) : (ly - fs - 3);
              layout.laneHitBoxes.push({ laneIdx: i, panel: tp, x: bx, y: by, w: Math.max(24, tw) + 8, h: fs + 6, isBottom });
            }
          } else {
            ctx.rotate(rad);
            ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
            ctx.fillText(lbl, 0, 0);
            const dx = Math.cos(rad) * tw, dy = Math.sin(rad) * tw;
            const hUsed = Math.abs(dy) + fs * 0.8;
            if (hUsed > maxHeightUsed) maxHeightUsed = hUsed;
            if (!isExport) {
              const x0 = Math.min(lx, lx + dx) - fs * 0.5;
              const y0 = Math.min(ly, ly + dy) - fs * 0.6;
              const x1 = Math.max(lx, lx + dx) + fs * 0.5;
              const y1 = Math.max(ly, ly + dy) + fs * 0.5;
              layout.laneHitBoxes.push({ laneIdx: i, panel: tp, x: x0, y: y0, w: Math.max(22, x1 - x0), h: Math.max(18, y1 - y0), isBottom });
            }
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
      const mxOffY = state.matrix.offsetY || 0;
      const mxTitleOffX = state.matrix.titleOffsetX || 0;
      const rows = state.matrix.rows;
      const titleAlign = state.matrix.titleAlign || 'right';

      ctx.save();
      ctx.font = `bold ${mfs}px ${fontFam}`;
      const maxTitleW = Math.max(24, ...rows.map(r => ctx.measureText(r.title || '').width));
      const titleAnchorRight = gelX - 12 + mxTitleOffX;
      const titleLeftX = titleAnchorRight - maxTitleW;

      // Optional bottom horizontal rule separating treatment matrix from gel/lanes
      if (state.matrix.showDivider) {
        ctx.strokeStyle = defaultTextColor;
        ctx.globalAlpha = 0.45;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(titleLeftX, topCursorY + 1 + mxOffY);
        ctx.lineTo(gelX + gelW, topCursorY + 1 + mxOffY);
        ctx.stroke();
        ctx.globalAlpha = 1;
        topCursorY -= 4;
      }

      ctx.fillStyle = defaultTextColor;
      ctx.textBaseline = 'middle';

      for (let ri = rows.length - 1; ri >= 0; ri--) {
        const row = rows[ri];
        const ry = topCursorY - rh / 2 + mxOffY;

        // Subtle row separator line
        if (state.matrix.showRowLines && ri < rows.length - 1) {
          ctx.save();
          ctx.strokeStyle = defaultTextColor;
          ctx.globalAlpha = 0.16;
          ctx.lineWidth = 0.8;
          ctx.beginPath();
          ctx.moveTo(titleLeftX, topCursorY + mxOffY);
          ctx.lineTo(gelX + gelW, topCursorY + mxOffY);
          ctx.stroke();
          ctx.restore();
        }

        // Row treatment label on the left
        ctx.font = `bold ${mfs}px ${fontFam}`;
        const tw = Math.max(20, ctx.measureText(row.title || '').width);
        if (titleAlign === 'left') {
          ctx.textAlign = 'left';
          ctx.fillText(row.title || '', titleLeftX, ry);
        } else {
          ctx.textAlign = 'right';
          ctx.fillText(row.title || '', titleAnchorRight, ry);
        }
        if (!isExport) {
          const hitX = titleAlign === 'left' ? (titleLeftX - 4) : (titleAnchorRight - tw - 4);
          layout.matrixTitleHitBoxes.push({ rowIdx: ri, x: hitX, y: ry - rh / 2, w: tw + 8, h: rh });
        }

        // Per-lane values (-, +, blank, text/numbers) OR Concentration Wedge Triangle (◢ / ◣)
        if (row.type === 'wedge') {
          for (const tp of topPanels) {
            const wg = computeWedgeGeom(row, tp, laneXs, gelX, ry, rh);
            if (!wg) continue;
            ctx.save();
            ctx.beginPath();
            ctx.moveTo(wg.pts[0][0], wg.pts[0][1]);
            ctx.lineTo(wg.pts[1][0], wg.pts[1][1]);
            ctx.lineTo(wg.pts[2][0], wg.pts[2][1]);
            ctx.closePath();
            if (wg.outline) {
              ctx.strokeStyle = defaultTextColor;
              ctx.lineWidth = 1.5;
              ctx.stroke();
            } else {
              ctx.fillStyle = defaultTextColor;
              ctx.fill();
            }
            ctx.restore();
          }
        } else {
          ctx.textAlign = 'center';
          for (const tp of topPanels) {
            const laneStep = laneXs.length > 1 ? Math.abs(laneXs[1] - laneXs[0]) * tp.rw : tp.rw * 0.25;
            const cellW = Math.max(22, Math.min(laneStep * 0.88, 72));
            const maxTextW = Math.max(24, laneStep * 0.92);
            for (let i = 0; i < state.lanes.count; i++) {
              const lx = gelX + tp.rx + laneXs[i] * tp.rw;
              const rawVal = (row.values && row.values[i] !== undefined) ? row.values[i] : '';
              const disp = formatMatrixCell(rawVal);

              // Store clickable hitbox for direct canvas toggle / inline edit!
              if (!isExport && tp === topPanels[0]) {
                layout.matrixHitBoxes.push({ rowIdx: ri, laneIdx: i, rowType: row.type || 'symbol', x: lx - cellW / 2, y: ry - rh / 2, w: cellW, h: rh, cx: lx, cy: ry });
              }

              if (disp) {
                const isSym = disp === '+' || disp === '−';
                const effFs = fitCellFontSize(disp, isSym ? mfs + 1 : mfs, isSym, maxTextW, fontFam);
                ctx.font = `${isSym ? 'bold ' : ''}${effFs}px ${fontFam}`;
                ctx.fillText(disp, lx, ry);
              }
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
        state.brackets.forEach((br, bIdx) => {
          const i0 = Math.max(0, Math.min(laneXs.length - 1, br.startLane));
          const i1 = Math.max(0, Math.min(laneXs.length - 1, br.endLane));
          const bxOff = br.offsetX || 0;
          const byOff = br.offsetY || 0;
          const x0 = gelX + tp.rx + Math.min(laneXs[i0], laneXs[i1]) * tp.rw - padHalf + bxOff;
          const x1 = gelX + tp.rx + Math.max(laneXs[i0], laneXs[i1]) * tp.rw + padHalf + bxOff;
          const by = topCursorY - (br.rowLevel || 0) * 28 + byOff;
          const col = br.color || defaultTextColor;
          const fs = br.fontSize || 12;
          ctx.save();
          ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = br.style === 'underline' ? 1.8 : 1.6;
          if (br.style === 'underline') {
            ctx.beginPath(); ctx.moveTo(x0, by); ctx.lineTo(x1, by); ctx.stroke();
          } else {
            ctx.beginPath(); ctx.moveTo(x0, by + 5); ctx.lineTo(x0, by); ctx.lineTo(x1, by); ctx.lineTo(x1, by + 5); ctx.stroke();
          }
          ctx.font = `${br.style === 'underline' ? '' : 'bold '}${fs}px ${fontFam}`;
          ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
          ctx.fillText(br.label || '', (x0 + x1) / 2, by - 4);
          if (!isExport && tp === topPanels[0]) {
            const lw = ctx.measureText(br.label || '').width;
            const cx = (x0 + x1) / 2;
            const hx0 = Math.min(x0, cx - lw / 2) - 4;
            const hx1 = Math.max(x1, cx + lw / 2) + 4;
            layout.bracketHitBoxes.push({ bracket: br, idx: bIdx, x: hx0, y: by - fs - 7, w: hx1 - hx0, h: fs + 15 });
          }
          ctx.restore();
        });
      }
    }

    // 7. Marker Rulers (per-panel in WB Stack mode, or shared in single/MC mode)
    const drawMarkerSet = (mkList, panelsForMk, allowUnit) => {
      for (const mk of mkList) {
        const isRight = mk.side === 'right';
        const sign = isRight ? 1 : -1;
        const edgeX = (isRight ? (gelX + gelW) : gelX) + sign * (mk.offsetX || 0);
        const tickLen = mk.tickLength || 7;
        const fs = mk.fontSize || 13;
        const col = mk.color || defaultTextColor;

        ctx.save();
        ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = 1.5;
        ctx.font = `${block.mode === 'wbStack' ? '' : 'bold '}${fs}px ${fontFam}`;

        if (allowUnit && mk.showUnitHeader && mk.unit) {
          const unitText = block.mode === 'wbStack' ? mk.unit : `(${mk.unit})`;
          const ux = (isRight ? edgeX + tickLen + 5 : edgeX - tickLen - 5) + (mk.unitOffsetX || 0);
          const uy = gelY + panelsForMk[0].ry - 6 + (mk.unitOffsetY || 0);
          ctx.textAlign = isRight ? 'left' : 'right';
          ctx.textBaseline = 'bottom';
          ctx.fillText(unitText, ux, uy);
          if (!isExport) {
            const uw = ctx.measureText(unitText).width;
            layout.markerUnitHitBoxes.push({
              marker: mk,
              x: isRight ? (ux - 4) : (ux - uw - 4),
              y: uy - fs - 3,
              w: uw + 8,
              h: fs + 6
            });
          }
        }

        ctx.textBaseline = 'middle';
        ctx.textAlign = isRight ? 'left' : 'right';

        for (const mp of panelsForMk) {
          for (const b of mk.bands) {
            if (b.y < -0.005 || b.y > 1.005) continue;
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
    };

    const markerPanels = block.mode === 'vertical' ? block.rects : [block.rects[0]];
    if (block.mode === 'wbStack') {
      const unitShownSide = { left: false, right: false };
      const topOnly = state.wbStack.unitTopOnly !== false;
      for (const mp of block.rects) {
        const mks = mp.panelMarkers || [];
        for (const mk of mks) {
          const allowUnit = !topOnly || !unitShownSide[mk.side || 'left'];
          drawMarkerSet([mk], [mp], allowUnit);
          if (allowUnit && mk.showUnitHeader && mk.unit) unitShownSide[mk.side || 'left'] = true;
        }
      }
    } else {
      drawMarkerSet(state.markers, markerPanels, true);
    }

    // Alignment hairline during Marker Drag
    if (!isExport && opts.activeDragGuideY !== null && opts.activeDragGuideY !== undefined) {
      const guidePanel = (block.mode === 'wbStack')
        ? (block.rects.find(r => r.id === state.wbStack.activePanelId) || block.rects[0])
        : markerPanels[0];
      const gy = gelY + guidePanel.ry + opts.activeDragGuideY * guidePanel.rh;
      ctx.save();
      ctx.strokeStyle = '#14b8a6'; ctx.lineWidth = 1.25; ctx.setLineDash([6, 4]);
      ctx.beginPath(); ctx.moveTo(gelX - 18, gy); ctx.lineTo(gelX + gelW + 18, gy); ctx.stroke();
      ctx.restore();
    }

    // 8. Free Annotations
    for (const an of state.annotations) {
      drawAnnotation(ctx, an, layout, fontFam, !isExport && an.id === opts.selectedAnnoId);
    }

    // 8.5 Hover Highlight for Draggable Labels (editor only)
    if (!isExport && opts.hoverHit && opts.hoverHit.box) {
      const hb = opts.hoverHit.box;
      ctx.save();
      ctx.strokeStyle = 'rgba(59, 130, 246, 0.78)';
      ctx.fillStyle = 'rgba(59, 130, 246, 0.10)';
      ctx.lineWidth = 1.25;
      ctx.setLineDash([3, 2]);
      ctx.fillRect(hb.x, hb.y, hb.w, hb.h);
      ctx.strokeRect(hb.x, hb.y, hb.w, hb.h);
      ctx.restore();
    }

    // 9. Analysis Overlays (editor only)
    if (!isExport) {
      const p0 = block.rects[0];
      for (const m of (state.analysis.measurements || [])) {
        if (m.x < -0.02 || m.x > 1.02 || m.y < -0.02 || m.y > 1.02) continue;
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
      const groupById = {};
      for (const g of (state.analysis.groups || [])) groupById[g.id] = g;
      (state.analysis.rois || []).forEach((roi, idx) => {
        const rx = gelX + p0.rx + roi.x * p0.rw, ry = gelY + p0.ry + roi.y * p0.rh;
        const rw = roi.w * p0.rw, rh = roi.h * p0.rh;
        const isSel = roi.id === opts.selectedRoiId;
        const grp = roi.groupId ? groupById[roi.groupId] : null;
        const baseCol = roi.isBg ? '#06b6d4' : (grp ? grp.color : '#f59e0b');

        ctx.save();
        // Visualize local background sampling zones for the selected signal ROI
        if (isSel && !roi.isBg && roi._bgRects && roi._bgRects.length) {
          ctx.fillStyle = 'rgba(6, 182, 212, 0.22)';
          ctx.strokeStyle = 'rgba(6, 182, 212, 0.75)';
          ctx.lineWidth = 1;
          ctx.setLineDash([2, 2]);
          for (const bgr of roi._bgRects) {
            const bx = gelX + p0.rx + bgr.x * p0.rw, by = gelY + p0.ry + bgr.y * p0.rh;
            const bwR = bgr.w * p0.rw, bhR = bgr.h * p0.rh;
            ctx.fillRect(bx, by, bwR, bhR);
            ctx.strokeRect(bx, by, bwR, bhR);
          }
        }

        ctx.strokeStyle = isSel ? '#3b82f6' : baseCol;
        ctx.lineWidth = isSel ? 2.2 : 1.6;
        ctx.setLineDash(roi.isBg ? [5, 3] : [4, 2]);
        ctx.strokeRect(rx, ry, rw, rh);
        ctx.setLineDash([]);
        ctx.fillStyle = roi.isBg ? 'rgba(6,182,212,0.12)' : (isSel ? 'rgba(59,130,246,0.10)' : 'rgba(245,158,11,0.06)');
        ctx.fillRect(rx, ry, rw, rh);

        // Bio-Rad style sub-band segments & draggable horizontal split boundaries inside ROI
        const bands = (!roi.isBg && Array.isArray(roi.bands)) ? roi.bands : [];
        if (bands.length >= 2 || (isSel && bands.length >= 1 && state.analysis.densConfig?.splitBands !== false)) {
          bands.forEach((b, bi) => {
            const by0 = ry + b.y0 * rh;
            const by1 = ry + b.y1 * rh;
            const bPeakY = ry + b.yPeak * rh;
            const isSelBand = opts.selectedBandId && b.id === opts.selectedBandId;
            const col = b.color || '#14b8a6';

            // Subtle band region highlight
            ctx.fillStyle = isSelBand ? 'rgba(59,130,246,0.22)' : 'rgba(20,184,166,0.10)';
            ctx.fillRect(rx + 1, by0, Math.max(1, rw - 2), Math.max(1, by1 - by0));

            // Top & bottom band boundary lines
            ctx.strokeStyle = col;
            ctx.lineWidth = isSelBand ? 2 : 1.3;
            ctx.beginPath();
            ctx.moveTo(rx, by0); ctx.lineTo(rx + rw, by0);
            ctx.moveTo(rx, by1); ctx.lineTo(rx + rw, by1);
            ctx.stroke();

            // Center peak tick
            ctx.save();
            ctx.strokeStyle = col;
            ctx.globalAlpha = 0.65;
            ctx.setLineDash([2, 2]);
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(rx + 2, bPeakY); ctx.lineTo(rx + rw - 2, bPeakY);
            ctx.stroke();
            ctx.restore();

            // Band # badge on right edge of ROI (shows ★ if set as reference band!)
            const tag = `#${b.index}${b.isRef ? '★' : ''}`;
            ctx.font = 'bold 9.5px monospace';
            const btw = ctx.measureText(tag).width + 6;
            const bty = Math.max(ry + 7, Math.min(ry + rh - 7, bPeakY));
            ctx.fillStyle = col;
            ctx.fillRect(rx + rw + 2, bty - 6.5, btw, 13);
            ctx.fillStyle = '#0f172a';
            ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
            ctx.fillText(tag, rx + rw + 5, bty);

            // Draggable horizontal handles for selected ROI's sub-bands
            if (isSel) {
              layout.subBandHandleHitBoxes.push({ roi, bandIdx: bi, edge: 'top', x: rx, y: by0, w: rw });
              layout.subBandHandleHitBoxes.push({ roi, bandIdx: bi, edge: 'bottom', x: rx, y: by1, w: rw });
            }
          });
        }

        // 8 resize handles on selected ROI
        if (isSel) {
          const pts = [
            [rx, ry], [rx + rw / 2, ry], [rx + rw, ry],
            [rx, ry + rh / 2], [rx + rw, ry + rh / 2],
            [rx, ry + rh], [rx + rw / 2, ry + rh], [rx + rw, ry + rh]
          ];
          ctx.fillStyle = '#ffffff'; ctx.strokeStyle = '#2563eb'; ctx.lineWidth = 1.5;
          for (const [hx, hy] of pts) {
            ctx.fillRect(hx - 3.5, hy - 3.5, 7, 7);
            ctx.strokeRect(hx - 3.5, hy - 3.5, 7, 7);
          }
        }

        let lbl;
        if (roi.isBg) {
          lbl = `BG ${roi.label || ''} (${((roi.rawMean || 0) * 100).toFixed(0)}%)`.trim();
        } else if (bands.length >= 2) {
          lbl = `${roi.label || ('#' + (idx + 1))} [${bands.length} bands]`;
        } else {
          const valDisp = (roi.ctrlNorm !== null && roi.ctrlNorm !== undefined)
            ? `N:${roi.ctrlNorm.toFixed(2)}`
            : (roi.relative || 0).toFixed(2);
          const grpTag = (state.analysis.groups && state.analysis.groups.length > 1 && grp) ? `${grp.name.slice(0, 6)}·` : '';
          lbl = `${grpTag}${roi.label || ('#' + (idx + 1))} (${valDisp})`;
        }
        ctx.font = 'bold 10px monospace';
        const tw = ctx.measureText(lbl).width + 8;
        ctx.fillStyle = isSel ? '#2563eb' : baseCol;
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
      const pg = resolvePointerGeom(an, gelX, gelY, gelW, gelH);
      ctx.beginPath(); ctx.moveTo(pg.tailX, pg.tailY); ctx.lineTo(pg.tipX, pg.tipY); ctx.stroke();
      const ang = Math.atan2(pg.tipY - pg.tailY, pg.tipX - pg.tailX);
      const hs = 6 + sw * 1.4;
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.moveTo(pg.tipX, pg.tipY);
      ctx.lineTo(pg.tipX - hs * Math.cos(ang - 0.48), pg.tipY - hs * Math.sin(ang - 0.48));
      ctx.lineTo(pg.tipX - hs * Math.cos(ang + 0.48), pg.tipY - hs * Math.sin(ang + 0.48));
      ctx.closePath(); ctx.fill();
      const fs = an.fontSize || 13;
      ctx.font = `${an.bold ? 'bold ' : ''}${fs}px ${fontFam}`;
      ctx.textAlign = pg.onRight ? 'left' : 'right'; ctx.textBaseline = 'middle';
      ctx.fillText(an.text || 'Target', pg.tailX + (pg.onRight ? 6 : -6), pg.tailY);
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
      if (an.type === 'pointer') {
        const pg = resolvePointerGeom(an, gelX, gelY, gelW, gelH);
        const fs = an.fontSize || 13;
        const tw = measureTextW(an.text || 'Target', `${an.bold ? 'bold ' : ''}${fs}px ${fontFam}`);
        const tx0 = pg.onRight ? pg.tailX + 6 : pg.tailX - 6 - tw;
        const tx1 = pg.onRight ? pg.tailX + 6 + tw : pg.tailX - 6;
        const bx0 = Math.min(pg.tipX, pg.tailX, tx0) - 6;
        const bx1 = Math.max(pg.tipX, pg.tailX, tx1) + 6;
        const by0 = Math.min(pg.tipY, pg.tailY) - fs * 0.7 - 4;
        const by1 = Math.max(pg.tipY, pg.tailY) + fs * 0.7 + 4;
        ctx.strokeRect(bx0, by0, bx1 - bx0, by1 - by0);
        ctx.setLineDash([]); ctx.fillStyle = '#ffffff';
        ctx.beginPath(); ctx.arc(pg.tipX, pg.tipY, 4.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.beginPath(); ctx.arc(pg.tailX, pg.tailY, 4.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      } else if (an.type === 'arrow' || an.type === 'rect') {
        ctx.strokeRect(Math.min(x1, x2) - 6, Math.min(y1, y2) - 10, Math.max(24, Math.abs(x2 - x1) + 12), Math.max(20, Math.abs(y2 - y1) + 20));
        ctx.setLineDash([]); ctx.fillStyle = '#ffffff';
        ctx.beginPath(); ctx.arc(x1, y1, 4.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.beginPath(); ctx.arc(x2, y2, 4.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      } else if (an.type === 'text') {
        const fs = an.fontSize || 15;
        const tw = measureTextW(an.text || 'Label', `${an.bold ? 'bold ' : ''}${fs}px ${fontFam}`);
        ctx.strokeRect(x1 - tw / 2 - 6, y1 - fs * 0.65 - 4, tw + 12, fs * 1.3 + 8);
      } else {
        ctx.strokeRect(x1 - 20, y1 - 14, 40, 28);
      }
    }
    ctx.restore();
  }

  return { computeLayout, computePanelsBlock, computeExactAutoMargins, getTopCursorStartOffset, renderFigure, measureTextW, resolvePointerGeom, fitCellFontSize, computeWedgeGeom, compositePanelWithMarkerRef };
})();
