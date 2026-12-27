// Multi-Format Export Engine: PNG / JPG / WebP / Editable Vector PDF / AI-Ready Layered SVG & Copy-to-AI
// 多格式导出引擎：PNG / JPG / WebP / 矢量 PDF / 分层 SVG / 工程文件保存与一键复制分层矢量到 AI

const GelExporter = (() => {
  function escXml(s) {
    return String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // Extract clean font stack with CJK fallback for Adobe Illustrator / Figma / Inkscape compatibility
  function primarySvgFont(fontFam) {
    if (!fontFam) return 'Arial, Microsoft YaHei, PingFang SC, sans-serif';
    const first = fontFam.split(',')[0].trim().replace(/^['"]|['"]$/g, '');
    if (first === '-apple-system') return 'PingFang SC, Microsoft YaHei, Arial, sans-serif';
    if (/Times/i.test(first)) return 'Times New Roman, SimSun, Songti SC, serif';
    if (/Courier/i.test(first)) return 'Courier New, Microsoft YaHei, monospace';
    return `${first}, Microsoft YaHei, PingFang SC, sans-serif`;
  }

  function renderToCanvas(state, dpi = 300) {
    const { croppedCanvas } = ImagePipeline.getCanvases();
    const layout = GelRenderer.computeLayout(croppedCanvas, state, false);
    const scale = Math.max(1, dpi / 72);
    const out = document.createElement('canvas');
    out.width = Math.max(1, Math.round(layout.totalW * scale));
    out.height = Math.max(1, Math.round(layout.totalH * scale));
    const ctx = out.getContext('2d');
    ctx.scale(scale, scale);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    GelRenderer.renderFigure(ctx, croppedCanvas, null, state, { isExport: true });
    return out;
  }

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 3500);
  }

  function getBaseName() {
    const src = ImagePipeline.getSource();
    return (src?.fileName || 'gel_figure').replace(/\.[^.]+$/, '');
  }

  function exportBitmap(state, format = 'png', dpi = 300, quality = 0.95) {
    const out = renderToCanvas(state, dpi);
    if (format === 'tiff') {
      const blob = TiffDecoder.encodeRgbTiff(out, dpi);
      downloadBlob(blob, `${getBaseName()}_geltool_${dpi}dpi.tif`);
      return;
    }
    const mimeMap = { png: 'image/png', jpeg: 'image/jpeg', webp: 'image/webp' };
    const extMap = { png: 'png', jpeg: 'jpg', webp: 'webp' };
    const mime = mimeMap[format] || 'image/png';
    const ext = extMap[format] || 'png';
    out.toBlob((blob) => {
      if (blob) downloadBlob(blob, `${getBaseName()}_geltool_${dpi}dpi.${ext}`);
    }, mime, quality);
  }

  async function copyPngToClipboard(state, dpi = 300) {
    const out = renderToCanvas(state, dpi);
    return new Promise((resolve, reject) => {
      out.toBlob(async (blob) => {
        if (!blob) return reject(new Error('Canvas empty'));
        try {
          await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
          resolve(true);
        } catch (err) {
          reject(err);
        }
      }, 'image/png');
    });
  }

  // Generate Adobe Illustrator / Figma / Inkscape Optimized Layered SVG
  // - Uses xmlns:xlink + both href & xlink:href so every version of AI imports embedded gels cleanly
  // - Uses explicit dy="0.35em" for vertical centering (AI ignores dominant-baseline="central")
  // - Organizes every logical element type into named <g id="..."> layers!
  function generateSVG(state) {
    const { croppedCanvas } = ImagePipeline.getCanvases();
    const layout = GelRenderer.computeLayout(croppedCanvas, state, false);
    const { block, gelX, gelY, gelW, gelH, totalW, totalH } = layout;

    const svgFont = escXml(primarySvgFont(state.layout.fontFamily));
    const fontFam = resolveRenderFont(state.layout.fontFamily);
    const defaultTextColor = state.layout.textColor || (state.layout.bgColor === '#000000' ? '#ffffff' : '#111111');
    const laneXs = getLanePositions(state.lanes);

    const parts = [];
    parts.push(`<?xml version="1.0" encoding="UTF-8"?>`);
    parts.push(`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${totalW}pt" height="${totalH}pt" viewBox="0 0 ${totalW} ${totalH}">`);

    // Layer 1: Background
    if (state.layout.bgColor !== 'transparent') {
      parts.push(`  <g id="Background">`);
      parts.push(`    <rect x="0" y="0" width="${totalW}" height="${totalH}" fill="${escXml(state.layout.bgColor)}"/>`);
      parts.push(`  </g>`);
    }

    // Layer 2: Gel Panel Images (each channel / WB strip is its own separate layer image!)
    parts.push(`  <g id="Gel_Images">`);
    block.rects.forEach((p, idx) => {
      const px = gelX + p.rx, py = gelY + p.ry;
      const srcCanvas = GelRenderer.compositePanelWithMarkerRef(p, true);
      const dataUrl = srcCanvas.toDataURL('image/png');
      const layerId = escXml((p.title || p.id || 'Gel').replace(/[^a-zA-Z0-9_\u4e00-\u9fa5-]/g, '_'));
      const imgId = block.mode === 'wbStack' ? `WB_Panel_${idx + 1}_${layerId}` : `Panel_${layerId}`;
      parts.push(`    <image id="${imgId}" x="${px}" y="${py}" width="${p.rw}" height="${p.rh}" href="${dataUrl}" xlink:href="${dataUrl}" preserveAspectRatio="none"/>`);
    });
    parts.push(`  </g>`);

    // Layer 3: Panel Borders
    if (state.layout.borderWidth > 0) {
      const bw = state.layout.borderWidth, half = bw / 2;
      parts.push(`  <g id="Borders">`);
      for (const p of block.rects) {
        const px = gelX + p.rx, py = gelY + p.ry;
        parts.push(`    <rect x="${px - half}" y="${py - half}" width="${p.rw + bw}" height="${p.rh + bw}" fill="none" stroke="${escXml(state.layout.borderColor)}" stroke-width="${bw}"/>`);
      }
      parts.push(`  </g>`);
    }

    // Layer 4: Multi-Channel / WB Stack Panel Titles
    if (block.showTitles) {
      if (block.mode === 'wbStack') {
        const fw = block.titleBold ? 'bold' : 'normal';
        parts.push(`  <g id="WB_Panel_Titles" font-family="${svgFont}" font-size="${block.titleFs}" font-weight="${fw}" fill="${escXml(defaultTextColor)}">`);
        for (const p of block.rects) {
          if (!p.title || p.titleY === null) continue;
          const tx = (gelX + p.titleX).toFixed(1);
          const ty = (gelY + p.titleY).toFixed(1);
          const anchor = p.titleAlign === 'right' ? 'end' : (p.titleAlign === 'left' ? 'start' : 'middle');
          const dyAttr = p.titleBaseline === 'top' ? ' dy="0.88em"' : (p.titleBaseline === 'middle' ? ' dy="0.35em"' : '');
          parts.push(`    <text x="${tx}" y="${ty}"${dyAttr} text-anchor="${anchor}">${escXml(p.title)}</text>`);
        }
        parts.push(`  </g>`);
      } else {
        const mcOffY = state.multichannel?.titleOffsetY || 0;
        parts.push(`  <g id="Channel_Titles" font-family="${svgFont}" font-size="${block.titleFs}" font-weight="bold">`);
        for (const p of block.rects) {
          if (!p.title || p.titleY === null) continue;
          const cx = (gelX + p.rx + p.rw / 2).toFixed(1);
          const ty = (gelY + p.titleY + mcOffY).toFixed(1);
          const col = (p.isMerge || state.layout.bgColor === '#ffffff') ? defaultTextColor : p.color;
          parts.push(`    <text x="${cx}" y="${ty}" fill="${escXml(col)}" text-anchor="middle">${escXml(p.title)}</text>`);
        }
        parts.push(`  </g>`);
      }
    }

    const topPanels = block.mode === 'horizontal' ? block.rects : [block.rects[0]];
    const lanePos = state.lanes.position || 'belowMatrix';
    const hasMatrix = state.matrix.enabled && state.matrix.rows.length > 0;
    let topCursorY = gelY - GelRenderer.getTopCursorStartOffset(block, state);

    const emitLanesSvg = (isBottom) => {
      if (!state.lanes.enabled) return;
      const fs = state.lanes.fontSize || 7;
      const fw = state.lanes.bold ? 'bold' : 'normal';
      const ang = isBottom ? 0 : (state.lanes.angle || 0);
      const laneOffY = state.lanes.offsetY || 0;
      const perOff = state.lanes.labelOffsets || {};
      const targetPanels = isBottom ? (block.mode === 'horizontal' ? block.rects : [block.rects[block.rects.length - 1]]) : topPanels;
      const baseY = (isBottom ? (gelY + gelH + 4.5 + fs * 0.85) : topCursorY) + laneOffY;
      let maxH = fs + 3;
      parts.push(`  <g id="Lane_Labels" font-family="${svgFont}" font-size="${fs}" font-weight="${fw}" fill="${escXml(defaultTextColor)}">`);
      for (const tp of targetPanels) {
        for (let i = 0; i < state.lanes.count; i++) {
          const lbl = state.lanes.labels[i] ?? '';
          if (!lbl) continue;
          const po = perOff[i] || { dx: 0, dy: 0 };
          const lx = (gelX + tp.rx + laneXs[i] * tp.rw + (po.dx || 0)).toFixed(2);
          const ly = (baseY + (po.dy || 0)).toFixed(2);
          if (ang === 0) {
            parts.push(`    <text x="${lx}" y="${ly}" text-anchor="middle">${escXml(lbl)}</text>`);
          } else {
            parts.push(`    <text x="0" y="0" dy="0.35em" transform="translate(${lx},${ly}) rotate(${ang})" text-anchor="start">${escXml(lbl)}</text>`);
            const tw = GelRenderer.measureTextW(lbl, `${state.lanes.bold ? 'bold ' : ''}${fs}px ${fontFam}`);
            const hU = Math.abs(Math.sin((ang * Math.PI) / 180)) * tw + fs * 0.8;
            if (hU > maxH) maxH = hU;
          }
        }
      }
      parts.push(`  </g>`);
      if (!isBottom) topCursorY -= (maxH + 3);
    };

    const emitMatrixSvg = () => {
      if (!hasMatrix) return;
      const mfs = state.matrix.fontSize || 7;
      const rh = state.matrix.rowHeight || 10;
      const mxOffY = state.matrix.offsetY || 0;
      const mxTitleOffX = state.matrix.titleOffsetX || 0;
      const rows = state.matrix.rows;
      const titleAlign = state.matrix.titleAlign || 'right';
      const maxTitleW = Math.max(12, ...rows.map(r => GelRenderer.measureTextW(r.title || '', `bold ${mfs}px ${fontFam}`)));
      const titleAnchorRight = gelX - 6 + mxTitleOffX;
      const titleLeftX = titleAnchorRight - maxTitleW;

      parts.push(`  <g id="Condition_Matrix" font-family="${svgFont}" font-size="${mfs}" fill="${escXml(defaultTextColor)}">`);
      if (state.matrix.showDivider) {
        parts.push(`    <line x1="${titleLeftX.toFixed(2)}" y1="${(topCursorY + 0.5 + mxOffY).toFixed(2)}" x2="${(gelX + gelW).toFixed(2)}" y2="${(topCursorY + 0.5 + mxOffY).toFixed(2)}" stroke="${escXml(defaultTextColor)}" stroke-opacity="0.45" stroke-width="0.6"/>`);
        topCursorY -= 2.5;
      }
      for (let ri = rows.length - 1; ri >= 0; ri--) {
        const row = rows[ri];
        const ry = (topCursorY - rh / 2 + mxOffY).toFixed(2);
        if (state.matrix.showRowLines && ri < rows.length - 1) {
          parts.push(`    <line x1="${titleLeftX.toFixed(2)}" y1="${(topCursorY + mxOffY).toFixed(2)}" x2="${(gelX + gelW).toFixed(2)}" y2="${(topCursorY + mxOffY).toFixed(2)}" stroke="${escXml(defaultTextColor)}" stroke-opacity="0.16" stroke-width="0.4"/>`);
        }
        const tx = titleAlign === 'left' ? titleLeftX.toFixed(2) : titleAnchorRight.toFixed(2);
        const anchor = titleAlign === 'left' ? 'start' : 'end';
        parts.push(`    <text x="${tx}" y="${ry}" dy="0.35em" text-anchor="${anchor}" font-weight="bold">${escXml(row.title || '')}</text>`);
        if (row.type === 'wedge') {
          for (const tp of topPanels) {
            const wg = GelRenderer.computeWedgeGeom(row, tp, laneXs, gelX, topCursorY - rh / 2 + mxOffY, rh);
            if (!wg) continue;
            const ptsStr = wg.pts.map(p => `${p[0].toFixed(2)},${p[1].toFixed(2)}`).join(' ');
            if (wg.outline) {
              parts.push(`    <polygon points="${ptsStr}" fill="none" stroke="${escXml(defaultTextColor)}" stroke-width="0.75"/>`);
            } else {
              parts.push(`    <polygon points="${ptsStr}" fill="${escXml(defaultTextColor)}"/>`);
            }
          }
        } else {
          for (const tp of topPanels) {
            const laneStep = laneXs.length > 1 ? Math.abs(laneXs[1] - laneXs[0]) * tp.rw : tp.rw * 0.25;
            const maxTextW = Math.max(10, laneStep * 0.92);
            for (let i = 0; i < state.lanes.count; i++) {
              const disp = formatMatrixCell(row.values ? row.values[i] : '');
              if (!disp) continue;
              const lx = (gelX + tp.rx + laneXs[i] * tp.rw).toFixed(2);
              const isSym = disp === '+' || disp === '−';
              const effFs = GelRenderer.fitCellFontSize(disp, isSym ? mfs + 0.5 : mfs, isSym, maxTextW, fontFam);
              parts.push(`    <text x="${lx}" y="${ry}" dy="0.35em" text-anchor="middle"${isSym ? ' font-weight="bold"' : ''} font-size="${effFs}">${escXml(disp)}</text>`);
            }
          }
        }
        topCursorY -= rh;
      }
      parts.push(`  </g>`);
      topCursorY -= 2.5;
    };

    // Layers 5 & 6: Lane Labels + Condition Matrix
    if (lanePos === 'bottom') { emitMatrixSvg(); emitLanesSvg(true); }
    else if (lanePos === 'aboveMatrix') { emitMatrixSvg(); emitLanesSvg(false); }
    else { emitLanesSvg(false); emitMatrixSvg(); }

    // Layer 7: Group Brackets
    if (state.brackets.length) {
      parts.push(`  <g id="Group_Brackets" font-family="${svgFont}">`);
      for (const tp of topPanels) {
        const laneStep = laneXs.length > 1 ? (laneXs[1] - laneXs[0]) * tp.rw : tp.rw * 0.2;
        const padHalf = Math.min(laneStep * 0.34, 11);
        for (const br of state.brackets) {
          const i0 = Math.max(0, Math.min(laneXs.length - 1, br.startLane));
          const i1 = Math.max(0, Math.min(laneXs.length - 1, br.endLane));
          const bxOff = br.offsetX || 0;
          const byOff = br.offsetY || 0;
          const x0 = gelX + tp.rx + Math.min(laneXs[i0], laneXs[i1]) * tp.rw - padHalf + bxOff;
          const x1 = gelX + tp.rx + Math.max(laneXs[i0], laneXs[i1]) * tp.rw + padHalf + bxOff;
          const by = topCursorY - (br.rowLevel || 0) * 13 + byOff;
          const col = escXml(br.color || defaultTextColor);
          const fs = br.fontSize || 7;
          if (br.style === 'underline') {
            parts.push(`    <line x1="${x0.toFixed(2)}" y1="${by.toFixed(2)}" x2="${x1.toFixed(2)}" y2="${by.toFixed(2)}" stroke="${col}" stroke-width="0.85"/>`);
            parts.push(`    <text x="${((x0 + x1) / 2).toFixed(2)}" y="${(by - 2).toFixed(2)}" text-anchor="middle" font-size="${fs}" fill="${col}">${escXml(br.label || '')}</text>`);
          } else {
            parts.push(`    <path d="M ${x0.toFixed(2)} ${(by + 2.5).toFixed(2)} L ${x0.toFixed(2)} ${by.toFixed(2)} L ${x1.toFixed(2)} ${by.toFixed(2)} L ${x1.toFixed(2)} ${(by + 2.5).toFixed(2)}" fill="none" stroke="${col}" stroke-width="0.75"/>`);
            parts.push(`    <text x="${((x0 + x1) / 2).toFixed(2)}" y="${(by - 2).toFixed(2)}" text-anchor="middle" font-weight="bold" font-size="${fs}" fill="${col}">${escXml(br.label || '')}</text>`);
          }
        }
      }
      parts.push(`  </g>`);
    }

    // Layer 8: Marker Rulers (per-panel in WB Stack mode, or shared in single/MC mode)
    const emitMarkerSvg = (mk, panelsForMk, allowUnit, idSuffix = '') => {
      const isRight = mk.side === 'right';
      const sign = isRight ? 1 : -1;
      const edgeX = (isRight ? (gelX + gelW) : gelX) + sign * (mk.offsetX || 0);
      const tickLen = mk.tickLength || 3;
      const fs = mk.fontSize || 7;
      const col = escXml(mk.color || defaultTextColor);
      const anchor = isRight ? 'start' : 'end';
      const fw = block.mode === 'wbStack' ? 'normal' : 'bold';
      const layerName = isRight ? 'Markers_Right' : 'Markers_Left';
      parts.push(`  <g id="${layerName}_${escXml(mk.id)}${idSuffix}" font-family="${svgFont}" font-size="${fs}" font-weight="${fw}">`);
      if (allowUnit && mk.showUnitHeader && mk.unit) {
        const unitText = block.mode === 'wbStack' ? mk.unit : `(${mk.unit})`;
        const ux = (isRight ? edgeX + tickLen + 2.5 : edgeX - tickLen - 2.5) + (mk.unitOffsetX || 0);
        const uy = gelY + panelsForMk[0].ry - 3 + (mk.unitOffsetY || 0);
        parts.push(`    <text x="${ux.toFixed(2)}" y="${uy.toFixed(2)}" fill="${col}" text-anchor="${anchor}">${escXml(unitText)}</text>`);
      }
      for (const mp of panelsForMk) {
        for (const b of mk.bands) {
          if (b.y < -0.005 || b.y > 1.005) continue;
          const by = (gelY + mp.ry + b.y * mp.rh).toFixed(2);
          const tx = isRight ? edgeX + tickLen : edgeX - tickLen;
          const lx = isRight ? tx + 2.5 : tx - 2.5;
          parts.push(`    <line x1="${edgeX.toFixed(2)}" y1="${by}" x2="${tx.toFixed(2)}" y2="${by}" stroke="${col}" stroke-width="0.75"/>`);
          parts.push(`    <text x="${lx.toFixed(2)}" y="${by}" dy="0.35em" fill="${col}" text-anchor="${anchor}">${escXml(b.label || String(b.value))}</text>`);
        }
      }
      parts.push(`  </g>`);
    };

    if (block.mode === 'wbStack') {
      const unitShownSide = { left: false, right: false };
      const topOnly = state.wbStack.unitTopOnly !== false;
      block.rects.forEach((mp, idx) => {
        for (const mk of (mp.panelMarkers || [])) {
          const sideKey = mk.side === 'right' ? 'right' : 'left';
          const allowUnit = !topOnly || !unitShownSide[sideKey];
          emitMarkerSvg(mk, [mp], allowUnit, `_P${idx + 1}`);
          if (mk.showUnitHeader && mk.unit) unitShownSide[sideKey] = true;
        }
      });
    } else {
      const markerPanels = block.mode === 'vertical' ? block.rects : [block.rects[0]];
      for (const mk of state.markers) emitMarkerSvg(mk, markerPanels, true, '');
    }

    // Layer 9: Free Annotations
    if (state.annotations.length) {
      parts.push(`  <g id="Annotations" font-family="${svgFont}">`);
      for (const an of state.annotations) {
        const x1 = gelX + an.x * gelW, y1 = gelY + an.y * gelH;
        const x2 = gelX + (an.x2 ?? an.x) * gelW, y2 = gelY + (an.y2 ?? an.y) * gelH;
        const col = escXml(an.color || '#ef4444');
        const sw = an.strokeWidth || 1;
        const dash = an.dashed ? ' stroke-dasharray="3 2"' : '';

        if (an.type === 'arrow') {
          const ang = Math.atan2(y2 - y1, x2 - x1);
          const head = 3.5 + sw * 1.6;
          const p1x = x2 - head * Math.cos(ang - 0.45), p1y = y2 - head * Math.sin(ang - 0.45);
          const p2x = x2 - head * Math.cos(ang + 0.45), p2y = y2 - head * Math.sin(ang + 0.45);
          parts.push(`    <g id="Arrow_${escXml(an.id)}">`);
          parts.push(`      <line x1="${x1.toFixed(2)}" y1="${y1.toFixed(2)}" x2="${x2.toFixed(2)}" y2="${y2.toFixed(2)}" stroke="${col}" stroke-width="${sw}"${dash}/>`);
          parts.push(`      <polygon points="${x2.toFixed(2)},${y2.toFixed(2)} ${p1x.toFixed(2)},${p1y.toFixed(2)} ${p2x.toFixed(2)},${p2y.toFixed(2)}" fill="${col}"/>`);
          parts.push(`    </g>`);
        } else if (an.type === 'triangle') {
          const sz = 3.2 + sw * 1.4;
          const dir = an.dir || 'right';
          let pts;
          if (dir === 'right') pts = `${(x1 + sz).toFixed(2)},${y1.toFixed(2)} ${(x1 - sz * 0.7).toFixed(2)},${(y1 - sz * 0.7).toFixed(2)} ${(x1 - sz * 0.7).toFixed(2)},${(y1 + sz * 0.7).toFixed(2)}`;
          else if (dir === 'left') pts = `${(x1 - sz).toFixed(2)},${y1.toFixed(2)} ${(x1 + sz * 0.7).toFixed(2)},${(y1 - sz * 0.7).toFixed(2)} ${(x1 + sz * 0.7).toFixed(2)},${(y1 + sz * 0.7).toFixed(2)}`;
          else if (dir === 'down') pts = `${x1.toFixed(2)},${(y1 + sz).toFixed(2)} ${(x1 - sz * 0.7).toFixed(2)},${(y1 - sz * 0.7).toFixed(2)} ${(x1 + sz * 0.7).toFixed(2)},${(y1 - sz * 0.7).toFixed(2)}`;
          else pts = `${x1.toFixed(2)},${(y1 - sz).toFixed(2)} ${(x1 - sz * 0.7).toFixed(2)},${(y1 + sz * 0.7).toFixed(2)} ${(x1 + sz * 0.7).toFixed(2)},${(y1 + sz * 0.7).toFixed(2)}`;
          parts.push(`    <polygon id="Tri_${escXml(an.id)}" points="${pts}" fill="${col}"/>`);
        } else if (an.type === 'pointer') {
          const pg = GelRenderer.resolvePointerGeom(an, gelX, gelY, gelW, gelH);
          const ang = Math.atan2(pg.tipY - pg.tailY, pg.tipX - pg.tailX);
          const hs = 3.0 + sw * 1.2;
          const p1x = pg.tipX - hs * Math.cos(ang - 0.48), p1y = pg.tipY - hs * Math.sin(ang - 0.48);
          const p2x = pg.tipX - hs * Math.cos(ang + 0.48), p2y = pg.tipY - hs * Math.sin(ang + 0.48);
          const fs = an.fontSize || 7, fw = an.bold ? 'bold' : 'normal';
          const anchor = pg.onRight ? 'start' : 'end';
          const tx = pg.tailX + (pg.onRight ? 3 : -3);
          parts.push(`    <g id="Pointer_${escXml(an.id)}">`);
          parts.push(`      <line x1="${pg.tailX.toFixed(2)}" y1="${pg.tailY.toFixed(2)}" x2="${pg.tipX.toFixed(2)}" y2="${pg.tipY.toFixed(2)}" stroke="${col}" stroke-width="${sw}"${dash}/>`);
          parts.push(`      <polygon points="${pg.tipX.toFixed(2)},${pg.tipY.toFixed(2)} ${p1x.toFixed(2)},${p1y.toFixed(2)} ${p2x.toFixed(2)},${p2y.toFixed(2)}" fill="${col}"/>`);
          parts.push(`      <text x="${tx.toFixed(2)}" y="${pg.tailY.toFixed(2)}" dy="0.35em" font-size="${fs}" font-weight="${fw}" fill="${col}" text-anchor="${anchor}">${escXml(an.text || 'Target')}</text>`);
          parts.push(`    </g>`);
        } else if (an.type === 'rect') {
          parts.push(`    <rect id="Rect_${escXml(an.id)}" x="${Math.min(x1, x2).toFixed(2)}" y="${Math.min(y1, y2).toFixed(2)}" width="${Math.abs(x2 - x1).toFixed(2)}" height="${Math.abs(y2 - y1).toFixed(2)}" fill="none" stroke="${col}" stroke-width="${sw}"${dash}/>`);
        } else if (an.type === 'text') {
          parts.push(`    <text id="Text_${escXml(an.id)}" x="${x1.toFixed(2)}" y="${y1.toFixed(2)}" dy="0.35em" font-size="${an.fontSize || 7.5}" font-weight="${an.bold ? 'bold' : 'normal'}" fill="${col}" text-anchor="middle">${escXml(an.text || 'Label')}</text>`);
        }
      }
      parts.push(`  </g>`);
    }

    parts.push(`</svg>`);
    return parts.join('\n');
  }

  function exportSVG(state) {
    const svgText = generateSVG(state);
    const blob = new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' });
    downloadBlob(blob, `${getBaseName()}_geltool.svg`);
  }

  async function exportPDF(state) {
    const blob = await VectorPdfWriter.buildPdfBlob(state);
    downloadBlob(blob, `${getBaseName()}_geltool.pdf`);
  }

  // Copy Editable Layered SVG directly to Clipboard for Adobe Illustrator / Figma / Inkscape!
  async function copyVectorToAI(state) {
    const svgText = generateSVG(state);
    // 1. Try writing both image/svg+xml + text/plain (Adobe Illustrator & Figma parse SVG from clipboard!)
    if (navigator.clipboard && typeof ClipboardItem !== 'undefined') {
      try {
        const items = {
          'text/plain': new Blob([svgText], { type: 'text/plain' })
        };
        try {
          await navigator.clipboard.write([
            new ClipboardItem({
              'image/svg+xml': new Blob([svgText], { type: 'image/svg+xml' }),
              'text/plain': new Blob([svgText], { type: 'text/plain' })
            })
          ]);
          return true;
        } catch {
          // Some browsers restrict image/svg+xml MIME in ClipboardItem; writing SVG XML to text/plain
          // works natively in Adobe Illustrator (CC 2019+), Figma, and Inkscape!
          await navigator.clipboard.write([new ClipboardItem(items)]);
          return true;
        }
      } catch {
        // Fall through to writeText / execCommand
      }
    }
    try {
      await navigator.clipboard.writeText(svgText);
      return true;
    } catch {
      const ta = document.createElement('textarea');
      ta.value = svgText;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      if (!ok) throw new Error('Clipboard access denied');
      return true;
    }
  }

  function buildProcessingLog(state) {
    const src = ImagePipeline.getSource();
    const a = state.adjust;
    const mc = state.multichannel;
    const isLinear = Math.abs(a.gamma - 1.0) < 0.005 && !a.bgFlatten;
    const lines = [
      `=== GelTool ${GELTOOL_VERSION} Processing Record ===`,
      `Timestamp: ${new Date().toISOString()}`,
      `Source: ${src ? `${src.fileName} (${src.width}×${src.height}, ${src.bitDepth}-bit)` : 'None'}`,
      `Integrity: ${isLinear ? 'LINEAR GLOBAL ADJUSTMENT ONLY' : 'INCLUDES NONLINEAR / SPATIAL CORRECTION (disclose in Methods)'}`,
      `Channel: ${a.channel} | LUT: ${a.lut} | Invert: ${a.invert ? 'Yes' : 'No'}`,
      `Levels: Black=${a.black.toFixed(1)}%, White=${a.white.toFixed(1)}%, Gamma=${a.gamma.toFixed(2)}`,
      `Brightness: ${a.brightness} | Contrast: ${a.contrast}`,
      `Background Flatten: ${a.bgFlatten ? `ON (Strength ${a.bgStrength}%, Radius ${a.bgRadius}px)` : 'OFF'}`,
      `Geometry: Rotate=${(a.rotate90 || 0) + (a.rotateDeg || 0)}°, FlipH=${a.flipH}, FlipV=${a.flipV}`,
      `Crop (norm): x=${a.crop.x.toFixed(3)}, y=${a.crop.y.toFixed(3)}, w=${a.crop.w.toFixed(3)}, h=${a.crop.h.toFixed(3)}`
    ];
    if (mc && mc.enabled && mc.channels.length) {
      lines.push(`Multi-Channel: ON | Layout=${mc.layout} | Blend=${mc.blend} | Channels=${mc.channels.map(c => `${c.name}(${c.color}, [${c.black}-${c.white}%], gain=${c.gain})`).join('; ')}`);
    }
    if (state.wbStack && state.wbStack.enabled && state.wbStack.panels.length) {
      lines.push(`WB Stack: ON | Width=${state.wbStack.targetWidthMm || 45}mm | TitlePos=${state.wbStack.titlePos} | Panels=${state.wbStack.panels.map(p => `${p.title || p.id}(visible=${p.visible}, levels=[${(p.adjust?.black ?? 0).toFixed(1)}-${(p.adjust?.white ?? 100).toFixed(1)}%], inv=${!!p.adjust?.invert})`).join('; ')}`);
    } else {
      lines.push(`Print Width: ${state.layout?.printWidthMm || 65}mm`);
    }
    return lines.join('\n');
  }

  function saveProject(state) {
    const src = ImagePipeline.getSource();
    if (!src) return;
    const { rawCanvas } = ImagePipeline.getCanvases();
    const payload = {
      version: 4,
      app: 'GelTool',
      appVersion: GELTOOL_VERSION,
      savedAt: new Date().toISOString(),
      sourceMeta: {
        fileName: src.fileName,
        width: src.width,
        height: src.height,
        bitDepth: src.bitDepth,
        isGrayscale: src.isGrayscale
      },
      sourceDataUrl: rawCanvas.toDataURL('image/png'),
      channelSources: ImagePipeline.serializeChannelSources(),
      wbSources: ImagePipeline.serializeWbSources(),
      markerRefSources: ImagePipeline.serializeMarkerRefSources(),
      state
    };
    downloadBlob(new Blob([JSON.stringify(payload)], { type: 'application/json' }), `${getBaseName()}.geltool.json`);
  }

  return {
    renderToCanvas, exportBitmap, copyPngToClipboard,
    exportSVG, generateSVG, exportPDF, copyVectorToAI,
    buildProcessingLog, saveProject
  };
})();
