// Pure JavaScript Editable Vector PDF 1.4 Generator (Lossless FlateDecode Images + Editable Latin/CJK Vector Text)
// 纯 JS 零依赖可编辑矢量 PDF 1.4 生成器（无损内嵌胶图 + 可编辑英文/中文矢量文字与矢量路径）

const VectorPdfWriter = (() => {
  function hexToPdfRgb(hex) {
    const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex || '#111111');
    if (!m) return '0 0 0';
    return `${(parseInt(m[1], 16) / 255).toFixed(3)} ${(parseInt(m[2], 16) / 255).toFixed(3)} ${(parseInt(m[3], 16) / 255).toFixed(3)}`;
  }

  // Check if string fits cleanly in WinAnsi (standard PDF Type1 Helvetica/Times)
  const WINANSI_EXTRA = {
    0x00B5: 0xB5, // µ
    0x03BC: 0xB5, // Greek μ -> micro sign µ
    0x00B1: 0xB1, // ±
    0x00B0: 0xB0, // °
    0x00D7: 0xD7, // ×
    0x2013: 0x96, // –
    0x2014: 0x97, // —
    0x2212: 0x2D  // minus -> hyphen
  };

  function encodeWinAnsi(str) {
    let out = '';
    for (let i = 0; i < str.length; i++) {
      const cp = str.charCodeAt(i);
      let b;
      if (cp >= 32 && cp <= 126) b = cp;
      else if (WINANSI_EXTRA[cp] !== undefined) b = WINANSI_EXTRA[cp];
      else return null; // Needs CIDFont (e.g. Chinese / Greek beta)

      if (b === 40 || b === 41 || b === 92) out += '\\' + String.fromCharCode(b);
      else if (b < 127) out += String.fromCharCode(b);
      else out += '\\' + b.toString(8).padStart(3, '0');
    }
    return `(${out})`;
  }

  function encodeUtf16BeHex(str) {
    let hex = '';
    for (let i = 0; i < str.length; i++) {
      hex += str.charCodeAt(i).toString(16).toUpperCase().padStart(4, '0');
    }
    return `<${hex}>`;
  }

  async function deflateRawRgb(uint8Rgb) {
    if (typeof CompressionStream !== 'undefined') {
      try {
        const cs = new CompressionStream('deflate');
        const writer = cs.writable.getWriter();
        writer.write(uint8Rgb);
        writer.close();
        const chunks = [];
        const reader = cs.readable.getReader();
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          chunks.push(value);
        }
        const total = chunks.reduce((s, c) => s + c.length, 0);
        const out = new Uint8Array(total);
        let off = 0;
        for (const c of chunks) { out.set(c, off); off += c.length; }
        return { data: out, compressed: true };
      } catch {
        // Fallback to uncompressed RGB
      }
    }
    return { data: uint8Rgb, compressed: false };
  }

  function canvasToRgbBytes(canvas) {
    const w = canvas.width, h = canvas.height;
    const d = canvas.getContext('2d').getImageData(0, 0, w, h).data;
    const rgb = new Uint8Array(w * h * 3);
    for (let i = 0, j = 0; i < d.length; i += 4, j += 3) {
      rgb[j] = d[i]; rgb[j + 1] = d[i + 1]; rgb[j + 2] = d[i + 2];
    }
    return rgb;
  }

  async function buildPdfBlob(state) {
    const { croppedCanvas } = ImagePipeline.getCanvases();
    const layout = GelRenderer.computeLayout(croppedCanvas, state, false);
    const { block, gelX, gelY, gelW, gelH, totalW, totalH } = layout;

    const fontFam = resolveRenderFont(state.layout.fontFamily);
    const isTimes = /Times/i.test(fontFam);
    const isMono = /Courier|Mono/i.test(fontFam);
    const defaultTextColor = state.layout.textColor || (state.layout.bgColor === '#000000' ? '#ffffff' : '#111111');
    const laneXs = getLanePositions(state.lanes);

    // Coordinate conversion: Canvas top-left -> PDF bottom-left
    const py = (y) => (totalH - y).toFixed(2);
    const px = (x) => x.toFixed(2);

    const ops = [];

    // Helper: draw editable vector text at canvas (x, y) with alignment & optional rotation
    function pushText(text, x, y, fs, bold, colorHex, align = 'left', baseline = 'middle', angleDeg = 0) {
      if (!text) return;
      const winEncoded = encodeWinAnsi(text);
      const useCjk = (winEncoded === null);
      const fontKey = useCjk ? '/FCJK' : (bold ? '/FB' : '/FR');
      const tw = GelRenderer.measureTextW(text, `${bold ? 'bold ' : ''}${fs}px ${fontFam}`);

      let dx = 0;
      if (align === 'center') dx = -tw / 2;
      else if (align === 'right') dx = -tw;

      let dy = 0;
      if (baseline === 'middle') dy = -fs * 0.34;
      else if (baseline === 'bottom') dy = fs * 0.12;
      else if (baseline === 'top') dy = -fs * 0.85;

      const rad = (-angleDeg * Math.PI) / 180; // PDF Y is flipped!
      const cos = Math.cos(rad), sin = Math.sin(rad);
      const tx = x + dx * cos - dy * (-sin);
      const ty = (totalH - y) + dx * sin + dy * cos;

      ops.push(`q ${hexToPdfRgb(colorHex)} rg BT ${fontKey} ${fs.toFixed(1)} Tf ${cos.toFixed(4)} ${sin.toFixed(4)} ${(-sin).toFixed(4)} ${cos.toFixed(4)} ${tx.toFixed(2)} ${ty.toFixed(2)} Tm ${useCjk ? encodeUtf16BeHex(text) : winEncoded} Tj ET Q`);
    }

    // 1. Background
    if (state.layout.bgColor !== 'transparent') {
      ops.push(`q ${hexToPdfRgb(state.layout.bgColor)} rg 0 0 ${px(totalW)} ${px(totalH)} re f Q`);
    }

    // 2. Embed each gel panel as a lossless FlateDecode RGB XObject
    const imageObjs = [];
    for (let i = 0; i < block.rects.length; i++) {
      const p = block.rects[i];
      const srcCanvas = GelRenderer.compositePanelWithMarkerRef(p, true);
      const rgb = canvasToRgbBytes(srcCanvas);
      const enc = await deflateRawRgb(rgb);
      const name = `Im${i}`;
      imageObjs.push({ name, width: srcCanvas.width, height: srcCanvas.height, data: enc.data, compressed: enc.compressed });

      const x0 = gelX + p.rx;
      const yBottom = totalH - (gelY + p.ry + p.rh);
      ops.push(`q ${px(p.rw)} 0 0 ${px(p.rh)} ${px(x0)} ${yBottom.toFixed(2)} cm /${name} Do Q`);

      // Panel title (WB Stack OR Multi-Channel)
      if (block.showTitles && p.title && p.titleY !== null) {
        if (block.mode === 'wbStack') {
          pushText(p.title, gelX + p.titleX, gelY + p.titleY, block.titleFs, !!block.titleBold, defaultTextColor, p.titleAlign || 'center', p.titleBaseline || 'top', 0);
        } else {
          const mcOffY = state.multichannel?.titleOffsetY || 0;
          const titleCol = (p.isMerge || state.layout.bgColor === '#ffffff') ? defaultTextColor : p.color;
          pushText(p.title, x0 + p.rw / 2, gelY + p.titleY + mcOffY, block.titleFs, true, titleCol, 'center', 'bottom', 0);
        }
      }

      // Panel border
      if (state.layout.borderWidth > 0) {
        const bw = state.layout.borderWidth;
        const half = bw / 2;
        ops.push(`q ${hexToPdfRgb(state.layout.borderColor)} RG ${bw.toFixed(2)} w ${px(x0 - half)} ${(yBottom - half).toFixed(2)} ${px(p.rw + bw)} ${px(p.rh + bw)} re S Q`);
      }
    }

    const topPanels = block.mode === 'horizontal' ? block.rects : [block.rects[0]];
    const lanePos = state.lanes.position || 'belowMatrix';
    const hasMatrix = state.matrix.enabled && state.matrix.rows.length > 0;
    let topCursorY = gelY - GelRenderer.getTopCursorStartOffset(block, state);

    const emitLanesPdf = (isBottom) => {
      if (!state.lanes.enabled) return;
      const fs = state.lanes.fontSize || 7;
      const ang = isBottom ? 0 : (state.lanes.angle || 0);
      const laneOffY = state.lanes.offsetY || 0;
      const perOff = state.lanes.labelOffsets || {};
      const targetPanels = isBottom ? (block.mode === 'horizontal' ? block.rects : [block.rects[block.rects.length - 1]]) : topPanels;
      const baseY = (isBottom ? (gelY + gelH + 4.5) : topCursorY) + laneOffY;
      let maxH = fs + 3;
      for (const tp of targetPanels) {
        for (let i = 0; i < state.lanes.count; i++) {
          const lbl = state.lanes.labels[i] ?? '';
          if (!lbl) continue;
          const po = perOff[i] || { dx: 0, dy: 0 };
          const lx = gelX + tp.rx + laneXs[i] * tp.rw + (po.dx || 0);
          const ly = baseY + (po.dy || 0);
          if (ang === 0) {
            pushText(lbl, lx, ly, fs, state.lanes.bold, defaultTextColor, 'center', isBottom ? 'top' : 'bottom', 0);
          } else {
            pushText(lbl, lx, ly, fs, state.lanes.bold, defaultTextColor, 'left', 'middle', ang);
            const tw = GelRenderer.measureTextW(lbl, `${state.lanes.bold ? 'bold ' : ''}${fs}px ${fontFam}`);
            const hU = Math.abs(Math.sin((ang * Math.PI) / 180)) * tw + fs * 0.8;
            if (hU > maxH) maxH = hU;
          }
        }
      }
      if (!isBottom) topCursorY -= (maxH + 3);
    };

    const emitMatrixPdf = () => {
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

      if (state.matrix.showDivider) {
        ops.push(`q ${hexToPdfRgb(defaultTextColor)} RG 0.6 w ${px(titleLeftX)} ${py(topCursorY + 0.5 + mxOffY)} m ${px(gelX + gelW)} ${py(topCursorY + 0.5 + mxOffY)} l S Q`);
        topCursorY -= 2.5;
      }
      for (let ri = rows.length - 1; ri >= 0; ri--) {
        const row = rows[ri];
        const ry = topCursorY - rh / 2 + mxOffY;
        if (state.matrix.showRowLines && ri < rows.length - 1) {
          ops.push(`q 0.72 0.72 0.72 RG 0.4 w ${px(titleLeftX)} ${py(topCursorY + mxOffY)} m ${px(gelX + gelW)} ${py(topCursorY + mxOffY)} l S Q`);
        }
        const tx = titleAlign === 'left' ? titleLeftX : titleAnchorRight;
        pushText(row.title || '', tx, ry, mfs, true, defaultTextColor, titleAlign, 'middle', 0);
        if (row.type === 'wedge') {
          const rgb = hexToPdfRgb(defaultTextColor);
          for (const tp of topPanels) {
            const wg = GelRenderer.computeWedgeGeom(row, tp, laneXs, gelX, ry, rh);
            if (!wg) continue;
            const pathCmd = `${px(wg.pts[0][0])} ${py(wg.pts[0][1])} m ${px(wg.pts[1][0])} ${py(wg.pts[1][1])} l ${px(wg.pts[2][0])} ${py(wg.pts[2][1])} l h`;
            if (wg.outline) ops.push(`q ${rgb} RG 0.75 w ${pathCmd} S Q`);
            else ops.push(`q ${rgb} rg ${pathCmd} f Q`);
          }
        } else {
          for (const tp of topPanels) {
            const laneStep = laneXs.length > 1 ? Math.abs(laneXs[1] - laneXs[0]) * tp.rw : tp.rw * 0.25;
            const maxTextW = Math.max(10, laneStep * 0.92);
            for (let i = 0; i < state.lanes.count; i++) {
              const disp = formatMatrixCell(row.values ? row.values[i] : '');
              if (!disp) continue;
              const lx = gelX + tp.rx + laneXs[i] * tp.rw;
              const isSym = disp === '+' || disp === '−';
              const effFs = GelRenderer.fitCellFontSize(disp, isSym ? mfs + 0.5 : mfs, isSym, maxTextW, fontFam);
              pushText(disp, lx, ry, effFs, isSym, defaultTextColor, 'center', 'middle', 0);
            }
          }
        }
        topCursorY -= rh;
      }
      topCursorY -= 2.5;
    };

    // 3 & 4. Lane Labels & Condition Matrix
    if (lanePos === 'bottom') { emitMatrixPdf(); emitLanesPdf(true); }
    else if (lanePos === 'aboveMatrix') { emitMatrixPdf(); emitLanesPdf(false); }
    else { emitLanesPdf(false); emitMatrixPdf(); }

    // 5. Group Brackets
    if (state.brackets.length) {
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
          const col = br.color || defaultTextColor;
          if (br.style === 'underline') {
            ops.push(`q ${hexToPdfRgb(col)} RG 0.85 w ${px(x0)} ${py(by)} m ${px(x1)} ${py(by)} l S Q`);
            pushText(br.label || '', (x0 + x1) / 2, by - 2, br.fontSize || 7, false, col, 'center', 'bottom', 0);
          } else {
            ops.push(`q ${hexToPdfRgb(col)} RG 0.75 w ${px(x0)} ${py(by + 2.5)} m ${px(x0)} ${py(by)} l ${px(x1)} ${py(by)} l ${px(x1)} ${py(by + 2.5)} l S Q`);
            pushText(br.label || '', (x0 + x1) / 2, by - 2, br.fontSize || 7, true, col, 'center', 'bottom', 0);
          }
        }
      }
    }

    // 6. Marker Rulers (per-panel in WB Stack mode, or shared in single/MC mode)
    const emitMarkerPdf = (mk, panelsForMk, allowUnit) => {
      const isRight = mk.side === 'right';
      const sign = isRight ? 1 : -1;
      const edgeX = (isRight ? (gelX + gelW) : gelX) + sign * (mk.offsetX || 0);
      const tickLen = mk.tickLength || 3;
      const fs = mk.fontSize || 7;
      const col = mk.color || defaultTextColor;
      const align = isRight ? 'left' : 'right';
      const isBold = block.mode !== 'wbStack';

      if (allowUnit && mk.showUnitHeader && mk.unit) {
        const unitText = block.mode === 'wbStack' ? mk.unit : `(${mk.unit})`;
        const ux = (isRight ? edgeX + tickLen + 2.5 : edgeX - tickLen - 2.5) + (mk.unitOffsetX || 0);
        const uy = gelY + panelsForMk[0].ry - 3 + (mk.unitOffsetY || 0);
        pushText(unitText, ux, uy, fs, isBold, col, align, 'bottom', 0);
      }
      for (const mp of panelsForMk) {
        for (const b of mk.bands) {
          if (b.y < -0.005 || b.y > 1.005) continue;
          const by = gelY + mp.ry + b.y * mp.rh;
          const tx = isRight ? edgeX + tickLen : edgeX - tickLen;
          const lx = isRight ? tx + 2.5 : tx - 2.5;
          ops.push(`q ${hexToPdfRgb(col)} RG 0.75 w ${px(edgeX)} ${py(by)} m ${px(tx)} ${py(by)} l S Q`);
          pushText(b.label || String(b.value), lx, by, fs, isBold, col, align, 'middle', 0);
        }
      }
    };

    if (block.mode === 'wbStack') {
      const unitShownSide = { left: false, right: false };
      const topOnly = state.wbStack.unitTopOnly !== false;
      for (const mp of block.rects) {
        for (const mk of (mp.panelMarkers || [])) {
          const sideKey = mk.side === 'right' ? 'right' : 'left';
          const allowUnit = !topOnly || !unitShownSide[sideKey];
          emitMarkerPdf(mk, [mp], allowUnit);
          if (mk.showUnitHeader && mk.unit) unitShownSide[sideKey] = true;
        }
      }
    } else {
      const markerPanels = block.mode === 'vertical' ? block.rects : [block.rects[0]];
      for (const mk of state.markers) emitMarkerPdf(mk, markerPanels, true);
    }

    // 7. Free Annotations
    for (const an of state.annotations) {
      const x1 = gelX + an.x * gelW, y1 = gelY + an.y * gelH;
      const x2 = gelX + (an.x2 ?? an.x) * gelW, y2 = gelY + (an.y2 ?? an.y) * gelH;
      const col = an.color || '#ef4444';
      const rgb = hexToPdfRgb(col);
      const sw = an.strokeWidth || 1;
      const dashCmd = an.dashed ? '[3 2] 0 d ' : '';

      if (an.type === 'arrow') {
        const ang = Math.atan2(y2 - y1, x2 - x1);
        const head = 3.5 + sw * 1.6;
        const p1x = x2 - head * Math.cos(ang - 0.45), p1y = y2 - head * Math.sin(ang - 0.45);
        const p2x = x2 - head * Math.cos(ang + 0.45), p2y = y2 - head * Math.sin(ang + 0.45);
        ops.push(`q ${rgb} RG ${sw} w ${dashCmd}${px(x1)} ${py(y1)} m ${px(x2)} ${py(y2)} l S Q`);
        ops.push(`q ${rgb} rg ${px(x2)} ${py(y2)} m ${px(p1x)} ${py(p1y)} l ${px(p2x)} ${py(p2y)} l f Q`);
      } else if (an.type === 'triangle') {
        const sz = 3.2 + sw * 1.4;
        const dir = an.dir || 'right';
        let pts;
        if (dir === 'right') pts = [[x1 + sz, y1], [x1 - sz * 0.7, y1 - sz * 0.7], [x1 - sz * 0.7, y1 + sz * 0.7]];
        else if (dir === 'left') pts = [[x1 - sz, y1], [x1 + sz * 0.7, y1 - sz * 0.7], [x1 + sz * 0.7, y1 + sz * 0.7]];
        else if (dir === 'down') pts = [[x1, y1 + sz], [x1 - sz * 0.7, y1 - sz * 0.7], [x1 + sz * 0.7, y1 - sz * 0.7]];
        else pts = [[x1, y1 - sz], [x1 - sz * 0.7, y1 + sz * 0.7], [x1 + sz * 0.7, y1 + sz * 0.7]];
        ops.push(`q ${rgb} rg ${px(pts[0][0])} ${py(pts[0][1])} m ${px(pts[1][0])} ${py(pts[1][1])} l ${px(pts[2][0])} ${py(pts[2][1])} l f Q`);
      } else if (an.type === 'pointer') {
        const pg = GelRenderer.resolvePointerGeom(an, gelX, gelY, gelW, gelH);
        const ang = Math.atan2(pg.tipY - pg.tailY, pg.tipX - pg.tailX);
        const hs = 3.0 + sw * 1.2;
        const p1x = pg.tipX - hs * Math.cos(ang - 0.48), p1y = pg.tipY - hs * Math.sin(ang - 0.48);
        const p2x = pg.tipX - hs * Math.cos(ang + 0.48), p2y = pg.tipY - hs * Math.sin(ang + 0.48);
        ops.push(`q ${rgb} RG ${sw} w ${dashCmd}${px(pg.tailX)} ${py(pg.tailY)} m ${px(pg.tipX)} ${py(pg.tipY)} l S Q`);
        ops.push(`q ${rgb} rg ${px(pg.tipX)} ${py(pg.tipY)} m ${px(p1x)} ${py(p1y)} l ${px(p2x)} ${py(p2y)} l f Q`);
        pushText(an.text || 'Target', pg.tailX + (pg.onRight ? 3 : -3), pg.tailY, an.fontSize || 7, !!an.bold, col, pg.onRight ? 'left' : 'right', 'middle', 0);
      } else if (an.type === 'rect') {
        const rx = Math.min(x1, x2), ry = Math.min(y1, y2);
        const rw = Math.abs(x2 - x1), rh = Math.abs(y2 - y1);
        ops.push(`q ${rgb} RG ${sw} w ${dashCmd}${px(rx)} ${(totalH - (ry + rh)).toFixed(2)} ${px(rw)} ${px(rh)} re S Q`);
      } else if (an.type === 'text') {
        pushText(an.text || 'Label', x1, y1, an.fontSize || 7.5, !!an.bold, col, 'center', 'middle', 0);
      }
    }

    // --- Assemble Binary PDF 1.4 Document ---
    const encUtf8 = new TextEncoder();
    const chunks = [];
    const offsets = [0]; // 1-indexed object byte offsets
    let byteLen = 0;

    function emitStr(s) {
      const b = encUtf8.encode(s);
      chunks.push(b); byteLen += b.length;
    }
    function emitBytes(u8) {
      chunks.push(u8); byteLen += u8.length;
    }
    function startObj(id) {
      offsets[id] = byteLen;
      emitStr(`${id} 0 obj\n`);
    }
    function endObj() { emitStr('\nendobj\n'); }

    emitStr('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');

    const baseFontReg = isTimes ? 'Times-Roman' : (isMono ? 'Courier' : 'Helvetica');
    const baseFontBold = isTimes ? 'Times-Bold' : (isMono ? 'Courier-Bold' : 'Helvetica-Bold');

    // Object IDs:
    // 1: Catalog, 2: Pages, 3: Page, 4: Content Stream,
    // 5: Font Regular, 6: Font Bold, 7: Font CJK Type0, 8: CJK CIDFont,
    // 9+: Image XObjects
    const imgStartId = 9;
    const xObjRefs = imageObjs.map((im, idx) => `/${im.name} ${imgStartId + idx} 0 R`).join(' ');

    startObj(1);
    emitStr('<< /Type /Catalog /Pages 2 0 R >>');
    endObj();

    startObj(2);
    emitStr('<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
    endObj();

    startObj(3);
    emitStr(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${totalW} ${totalH}] /Contents 4 0 R /Resources << /Font << /FR 5 0 R /FB 6 0 R /FCJK 7 0 R >> /XObject << ${xObjRefs} >> >> >>`);
    endObj();

    const contentBytes = encUtf8.encode(ops.join('\n'));
    startObj(4);
    emitStr(`<< /Length ${contentBytes.length} >>\nstream\n`);
    emitBytes(contentBytes);
    emitStr('\nendstream');
    endObj();

    startObj(5);
    emitStr(`<< /Type /Font /Subtype /Type1 /BaseFont /${baseFontReg} /Encoding /WinAnsiEncoding >>`);
    endObj();

    startObj(6);
    emitStr(`<< /Type /Font /Subtype /Type1 /BaseFont /${baseFontBold} /Encoding /WinAnsiEncoding >>`);
    endObj();

    // CJK Type0 Font (editable Chinese text in Acrobat, Illustrator, Chrome, Edge!)
    startObj(7);
    emitStr('<< /Type /Font /Subtype /Type0 /BaseFont /STSong-Light-UniGB-UTF16-H /Encoding /UniGB-UTF16-H /DescendantFonts [8 0 R] >>');
    endObj();

    startObj(8);
    emitStr('<< /Type /Font /Subtype /CIDFontType0 /BaseFont /STSong-Light /CIDSystemInfo << /Registry (Adobe) /Ordering (GB1) /Supplement 2 >> /DW 1000 >>');
    endObj();

    // Image XObjects
    imageObjs.forEach((im, idx) => {
      startObj(imgStartId + idx);
      const filter = im.compressed ? '/Filter /FlateDecode ' : '';
      emitStr(`<< /Type /XObject /Subtype /Image /Width ${im.width} /Height ${im.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 ${filter}/Length ${im.data.length} >>\nstream\n`);
      emitBytes(im.data);
      emitStr('\nendstream');
      endObj();
    });

    const totalObjs = imgStartId + imageObjs.length;
    const xrefPos = byteLen;
    emitStr(`xref\n0 ${totalObjs}\n`);
    emitStr('0000000000 65535 f \n');
    for (let id = 1; id < totalObjs; id++) {
      emitStr(String(offsets[id]).padStart(10, '0') + ' 00000 n \n');
    }
    emitStr(`trailer\n<< /Size ${totalObjs} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`);

    return new Blob(chunks, { type: 'application/pdf' });
  }

  return { buildPdfBlob };
})();
