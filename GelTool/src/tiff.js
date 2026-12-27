// Pure JavaScript 8/16/32-bit TIFF Codec
// Decoder: Uncompressed, LZW (5), PackBits (32773), Deflate (8/32946), Predictor 2, Strips/Tiles, Planar, Palette, MinIsWhite
// Encoder: Lossless 24-bit RGB TIFF with exact DPI resolution tags (XResolution / YResolution / ResolutionUnit)
// 纯 JS 8/16/32-bit TIFF 编解码器（解码支持无压缩/LZW/PackBits/Deflate/调色板/分平面；编码支持带真实 DPI 标签的无损 RGB TIFF）

const TiffDecoder = (() => {
  async function inflateBytes(bytes) {
    if (typeof DecompressionStream === 'undefined') {
      throw new Error('Deflate TIFF requires a modern browser with DecompressionStream');
    }
    const tryFmt = async (fmt) => {
      const ds = new DecompressionStream(fmt);
      const writer = ds.writable.getWriter();
      writer.write(bytes);
      writer.close();
      const chunks = [];
      const reader = ds.readable.getReader();
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        chunks.push(value);
      }
      const total = chunks.reduce((s, c) => s + c.length, 0);
      const out = new Uint8Array(total);
      let off = 0;
      for (const c of chunks) { out.set(c, off); off += c.length; }
      return out;
    };
    try {
      return await tryFmt('deflate');
    } catch {
      return await tryFmt('deflate-raw');
    }
  }

  function decodePackBits(src) {
    const out = [];
    let i = 0;
    while (i < src.length) {
      let n = src[i++];
      if (n > 127) n -= 256;
      if (n >= 0) {
        const count = n + 1;
        for (let k = 0; k < count && i < src.length; k++) out.push(src[i++]);
      } else if (n !== -128) {
        const count = -n + 1;
        const val = src[i++];
        for (let k = 0; k < count; k++) out.push(val);
      }
    }
    return new Uint8Array(out);
  }

  // Standard TIFF LZW (MSB-first variable-width 9..12 bit codes, Clear=256, EOI=257)
  function decodeLzw(src, maxBytes = 0) {
    const CLEAR = 256, EOI = 257;
    const prefix = new Int32Array(4096);
    const suffix = new Uint8Array(4096);
    const stack = new Uint8Array(4096);
    let bitPos = 0;
    const totalBits = src.length * 8;

    const readCode = (width) => {
      if (bitPos + width > totalBits) return EOI;
      let val = 0;
      for (let i = 0; i < width; i++) {
        const bIdx = bitPos >> 3;
        const bit = (src[bIdx] >> (7 - (bitPos & 7))) & 1;
        val = (val << 1) | bit;
        bitPos++;
      }
      return val;
    };

    let codeSize = 9;
    let nextCode = 258;
    let oldCode = -1;
    let firstChar = 0;

    const initTable = () => {
      for (let i = 0; i < 256; i++) { prefix[i] = -1; suffix[i] = i; }
      codeSize = 9;
      nextCode = 258;
      oldCode = -1;
    };
    initTable();

    const chunks = [];
    let curBuf = new Uint8Array(maxBytes > 0 ? Math.min(maxBytes, 262144) : 65536);
    let curLen = 0;
    let totalOut = 0;

    const pushByte = (b) => {
      if (maxBytes > 0 && totalOut >= maxBytes) return;
      if (curLen >= curBuf.length) {
        chunks.push(curBuf);
        curBuf = new Uint8Array(65536);
        curLen = 0;
      }
      curBuf[curLen++] = b;
      totalOut++;
    };

    while (true) {
      const code = readCode(codeSize);
      if (code === EOI) break;
      if (code === CLEAR) {
        initTable();
        const c = readCode(codeSize);
        if (c === EOI) break;
        if (c < 256) {
          pushByte(c);
          oldCode = c;
          firstChar = c;
        }
        continue;
      }

      if (oldCode === -1) {
        if (code < 256) {
          pushByte(code);
          oldCode = code;
          firstChar = code;
        }
        continue;
      }

      let inCode = code;
      let sp = 0;
      if (code >= nextCode) {
        stack[sp++] = firstChar;
        inCode = oldCode;
      }
      while (inCode >= 256 && sp < 4096) {
        stack[sp++] = suffix[inCode];
        inCode = prefix[inCode];
      }
      firstChar = suffix[inCode];
      stack[sp++] = firstChar;

      while (sp > 0) pushByte(stack[--sp]);

      if (nextCode < 4096) {
        prefix[nextCode] = oldCode;
        suffix[nextCode] = firstChar;
        nextCode++;
        // TIFF LZW bumps bit width 1 step early (511, 1023, 2047)
        if (nextCode === 511) codeSize = 10;
        else if (nextCode === 1023) codeSize = 11;
        else if (nextCode === 2047) codeSize = 12;
      }
      oldCode = code;
    }

    const out = new Uint8Array(totalOut);
    let off = 0;
    for (const ch of chunks) { out.set(ch, off); off += ch.length; }
    out.set(curBuf.subarray(0, curLen), off);
    return out;
  }

  async function decode(arrayBuffer) {
    const dv = new DataView(arrayBuffer);
    const bytes = new Uint8Array(arrayBuffer);
    if (dv.byteLength < 8) throw new Error('Invalid TIFF');
    const bom = dv.getUint16(0, false);
    let le;
    if (bom === 0x4949) le = true;
    else if (bom === 0x4D4D) le = false;
    else throw new Error('Not a TIFF file');

    const magic = dv.getUint16(2, le);
    if (magic !== 42) throw new Error('Unsupported TIFF magic (BigTIFF not supported)');

    const ifdOffset = dv.getUint32(4, le);
    const numEntries = dv.getUint16(ifdOffset, le);

    const typeSize = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 6: 1, 7: 1, 8: 2, 9: 4, 10: 8, 11: 4, 12: 8 };
    const tags = {};

    for (let i = 0; i < numEntries; i++) {
      const entryOff = ifdOffset + 2 + i * 12;
      const tag = dv.getUint16(entryOff, le);
      const type = dv.getUint16(entryOff + 2, le);
      const count = dv.getUint32(entryOff + 4, le);
      const sz = (typeSize[type] || 1) * count;
      const valOff = sz <= 4 ? entryOff + 8 : dv.getUint32(entryOff + 8, le);

      const readVal = (idx) => {
        const o = valOff + idx * (typeSize[type] || 1);
        switch (type) {
          case 1: case 7: return dv.getUint8(o);
          case 3: return dv.getUint16(o, le);
          case 4: return dv.getUint32(o, le);
          case 6: return dv.getInt8(o);
          case 8: return dv.getInt16(o, le);
          case 9: return dv.getInt32(o, le);
          case 11: return dv.getFloat32(o, le);
          case 12: return dv.getFloat64(o, le);
          case 5: return dv.getUint32(o, le) / (dv.getUint32(o + 4, le) || 1);
          default: return dv.getUint8(o);
        }
      };

      if (count === 1) {
        tags[tag] = readVal(0);
      } else {
        const arr = [];
        for (let k = 0; k < count; k++) arr.push(readVal(k));
        tags[tag] = arr;
      }
    }

    const width = tags[256];
    const height = tags[257];
    const bpsRaw = tags[258] || 8;
    const bps = Array.isArray(bpsRaw) ? bpsRaw[0] : bpsRaw;
    const compression = tags[259] || 1;
    const photometric = tags[262] !== undefined ? tags[262] : 1;
    const spp = tags[277] || 1;
    const planarConfig = tags[284] || 1; // 1 = Chunky (RGBRGB), 2 = Planar (RRR...GGG...BBB)
    const predictor = tags[317] || 1;
    const colorMap = tags[320] || null;
    const sampleFormatRaw = tags[339] || 1;
    const sampleFormat = Array.isArray(sampleFormatRaw) ? sampleFormatRaw[0] : sampleFormatRaw;

    if (!width || !height) throw new Error('Missing TIFF dimensions');
    if (![8, 16, 32].includes(bps)) throw new Error(`Unsupported BitsPerSample: ${bps}`);

    const bytesPerSample = bps / 8;
    const effectiveSpp = planarConfig === 2 ? 1 : spp;
    const rowBytes = width * spp * bytesPerSample;
    const rawPixels = new Uint8Array(height * rowBytes);

    const decompressBlock = async (slice, expectedBytes = 0) => {
      if (compression === 1) return slice;
      if (compression === 5) return decodeLzw(slice, expectedBytes);
      if (compression === 32773) return decodePackBits(slice);
      if (compression === 8 || compression === 32946) return await inflateBytes(slice);
      throw new Error(`Unsupported TIFF compression: ${compression}`);
    };

    const undoHorizontalPredictor = (buf, w, rows, strideSpp) => {
      if (predictor !== 2) return;
      if (bps === 8) {
        for (let r = 0; r < rows; r++) {
          const base = r * w * strideSpp;
          for (let x = strideSpp; x < w * strideSpp; x++) {
            if (base + x >= buf.length) return;
            buf[base + x] = (buf[base + x] + buf[base + x - strideSpp]) & 0xff;
          }
        }
      } else if (bps === 16) {
        const dvB = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
        for (let r = 0; r < rows; r++) {
          const base = r * w * strideSpp;
          for (let x = strideSpp; x < w * strideSpp; x++) {
            const byteOff = (base + x) * 2;
            if (byteOff + 1 >= buf.byteLength) return;
            const cur = dvB.getUint16(byteOff, le);
            const prev = dvB.getUint16((base + x - strideSpp) * 2, le);
            dvB.setUint16(byteOff, (cur + prev) & 0xffff, le);
          }
        }
      }
    };

    if (tags[273]) {
      const offsets = Array.isArray(tags[273]) ? tags[273] : [tags[273]];
      const counts = Array.isArray(tags[279]) ? tags[279] : [tags[279]];
      const rowsPerStrip = tags[278] || height;
      const stripsPerPlane = Math.ceil(height / rowsPerStrip);

      if (planarConfig === 2 && spp >= 3) {
        // Planar storage: interleave planes into rawPixels
        const planeRowBytes = width * bytesPerSample;
        for (let ch = 0; ch < Math.min(spp, 4); ch++) {
          let dstRow = 0;
          for (let sp = 0; sp < stripsPerPlane && dstRow < height; sp++) {
            const sIdx = ch * stripsPerPlane + sp;
            if (sIdx >= offsets.length) break;
            const off = offsets[sIdx];
            const cnt = counts[sIdx] || (bytes.length - off);
            const rowsHere = Math.min(rowsPerStrip, height - dstRow);
            const stripData = await decompressBlock(bytes.subarray(off, off + cnt), rowsHere * planeRowBytes);
            undoHorizontalPredictor(stripData, width, rowsHere, 1);
            for (let r = 0; r < rowsHere; r++) {
              for (let x = 0; x < width; x++) {
                const srcO = (r * width + x) * bytesPerSample;
                const dstO = ((dstRow + r) * width + x) * spp * bytesPerSample + ch * bytesPerSample;
                for (let b = 0; b < bytesPerSample; b++) rawPixels[dstO + b] = stripData[srcO + b];
              }
            }
            dstRow += rowsHere;
          }
        }
      } else {
        let dstRow = 0;
        for (let s = 0; s < offsets.length && dstRow < height; s++) {
          const off = offsets[s];
          const cnt = counts[s] || (bytes.length - off);
          const rowsHere = Math.min(rowsPerStrip, height - dstRow);
          const stripData = await decompressBlock(bytes.subarray(off, off + cnt), rowsHere * rowBytes);
          undoHorizontalPredictor(stripData, width, rowsHere, effectiveSpp);
          const copyLen = Math.min(rowsHere * rowBytes, stripData.length);
          rawPixels.set(stripData.subarray(0, copyLen), dstRow * rowBytes);
          dstRow += rowsHere;
        }
      }
    } else if (tags[324]) {
      const tw = tags[322];
      const th = tags[323];
      const offsets = Array.isArray(tags[324]) ? tags[324] : [tags[324]];
      const counts = Array.isArray(tags[325]) ? tags[325] : [tags[325]];
      const tilesAcross = Math.ceil(width / tw);
      for (let tIdx = 0; tIdx < offsets.length; tIdx++) {
        const tx = (tIdx % tilesAcross) * tw;
        const ty = Math.floor(tIdx / tilesAcross) * th;
        const cnt = counts[tIdx] || (bytes.length - offsets[tIdx]);
        const tileData = await decompressBlock(bytes.subarray(offsets[tIdx], offsets[tIdx] + cnt), tw * th * spp * bytesPerSample);
        undoHorizontalPredictor(tileData, tw, th, spp);
        const copyW = Math.min(tw, width - tx);
        const copyH = Math.min(th, height - ty);
        for (let r = 0; r < copyH; r++) {
          const srcStart = r * tw * spp * bytesPerSample;
          const rowCopy = Math.min(copyW * spp * bytesPerSample, Math.max(0, tileData.length - srcStart));
          if (rowCopy <= 0) break;
          const dstStart = ((ty + r) * width + tx) * spp * bytesPerSample;
          rawPixels.set(tileData.subarray(srcStart, srcStart + rowCopy), dstStart);
        }
      }
    } else {
      throw new Error('TIFF missing StripOffsets and TileOffsets');
    }

    const totalPx = width * height;
    const rArr = new Float32Array(totalPx);
    const gArr = new Float32Array(totalPx);
    const bArr = new Float32Array(totalPx);
    const dvRaw = new DataView(rawPixels.buffer);

    const maxScale = bps === 8 ? 255 : (bps === 16 ? 65535 : 1);
    let minVal = Infinity, maxVal = -Infinity;

    const readSample = (byteIdx) => {
      if (bps === 8) return rawPixels[byteIdx] / 255;
      if (bps === 16) {
        if (sampleFormat === 2) return (dvRaw.getInt16(byteIdx, le) + 32768) / 65535;
        return dvRaw.getUint16(byteIdx, le) / 65535;
      }
      if (bps === 32 && sampleFormat === 3) return dvRaw.getFloat32(byteIdx, le);
      return dvRaw.getUint32(byteIdx, le) / 4294967295;
    };

    const isPalette = photometric === 3 && Array.isArray(colorMap) && colorMap.length >= 3 * (1 << bps);
    const isCmyk = photometric === 5 && spp >= 4;
    const isColor = isPalette || isCmyk || (photometric === 2 && spp >= 3);
    const invertPhoto = photometric === 0;
    const palStride = isPalette ? (1 << bps) : 0;

    for (let i = 0; i < totalPx; i++) {
      const base = i * spp * bytesPerSample;
      if (isPalette) {
        const idxVal = bps === 8 ? rawPixels[base] : dvRaw.getUint16(base, le);
        const ci = Math.min(palStride - 1, idxVal);
        const rv = colorMap[ci] / 65535;
        const gv = colorMap[palStride + ci] / 65535;
        const bv = colorMap[palStride * 2 + ci] / 65535;
        rArr[i] = rv; gArr[i] = gv; bArr[i] = bv;
        const lum = 0.299 * rv + 0.587 * gv + 0.114 * bv;
        if (lum < minVal) minVal = lum;
        if (lum > maxVal) maxVal = lum;
      } else if (isCmyk) {
        const c = readSample(base);
        const m = readSample(base + bytesPerSample);
        const yv = readSample(base + bytesPerSample * 2);
        const k = readSample(base + bytesPerSample * 3);
        const rv = (1 - c) * (1 - k);
        const gv = (1 - m) * (1 - k);
        const bv = (1 - yv) * (1 - k);
        rArr[i] = rv; gArr[i] = gv; bArr[i] = bv;
        const lum = 0.299 * rv + 0.587 * gv + 0.114 * bv;
        if (lum < minVal) minVal = lum;
        if (lum > maxVal) maxVal = lum;
      } else if (isColor) {
        const rv = readSample(base);
        const gv = readSample(base + bytesPerSample);
        const bv = readSample(base + bytesPerSample * 2);
        rArr[i] = rv; gArr[i] = gv; bArr[i] = bv;
        const lum = 0.299 * rv + 0.587 * gv + 0.114 * bv;
        if (lum < minVal) minVal = lum;
        if (lum > maxVal) maxVal = lum;
      } else {
        let v = readSample(base);
        if (invertPhoto) v = 1 - v;
        rArr[i] = v; gArr[i] = v; bArr[i] = v;
        if (v < minVal) minVal = v;
        if (v > maxVal) maxVal = v;
      }
    }

    if (bps === 32 && maxVal > minVal && (maxVal > 1 || minVal < 0)) {
      const span = maxVal - minVal;
      for (let i = 0; i < totalPx; i++) {
        rArr[i] = (rArr[i] - minVal) / span;
        gArr[i] = (gArr[i] - minVal) / span;
        bArr[i] = (bArr[i] - minVal) / span;
      }
      minVal = 0; maxVal = 1;
    }

    return {
      width, height, r: rArr, g: gArr, b: bArr,
      bitDepth: bps, rawMax: maxScale, isGrayscale: !isColor, minVal, maxVal
    };
  }

  // Encode an HTMLCanvasElement as a lossless uncompressed 24-bit RGB Baseline TIFF with exact DPI metadata!
  function encodeRgbTiff(canvas, dpi = 300) {
    const w = canvas.width, h = canvas.height;
    const rgba = canvas.getContext('2d').getImageData(0, 0, w, h).data;
    return buildWithResUnit(w, h, rgba, Math.max(72, Math.round(dpi)));
  }

  function buildWithResUnit(w, h, rgba, dpi) {
    const pixelBytes = w * h * 3;
    const numEntries = 12;
    const ifdOffset = 8;
    const ifdSize = 2 + numEntries * 12 + 4; // 150 bytes
    const bpsOffset = ifdOffset + ifdSize;   // 158
    const xResOffset = bpsOffset + 6;        // 164
    const yResOffset = xResOffset + 8;       // 172
    const dataOffset = yResOffset + 8;       // 180

    const buf = new ArrayBuffer(dataOffset + pixelBytes);
    const dv = new DataView(buf);
    const u8 = new Uint8Array(buf);

    dv.setUint16(0, 0x4949, false);
    dv.setUint16(2, 42, true);
    dv.setUint32(4, ifdOffset, true);

    let pos = ifdOffset;
    dv.setUint16(pos, numEntries, true); pos += 2;
    const writeTag = (tag, type, count, val) => {
      dv.setUint16(pos, tag, true);
      dv.setUint16(pos + 2, type, true);
      dv.setUint32(pos + 4, count, true);
      if (type === 3 && count === 1) dv.setUint16(pos + 8, val, true);
      else dv.setUint32(pos + 8, val, true);
      pos += 12;
    };

    writeTag(256, 4, 1, w);            // ImageWidth
    writeTag(257, 4, 1, h);            // ImageLength
    writeTag(258, 3, 3, bpsOffset);    // BitsPerSample = [8, 8, 8]
    writeTag(259, 3, 1, 1);            // Compression = 1 (None)
    writeTag(262, 3, 1, 2);            // Photometric = 2 (RGB)
    writeTag(273, 4, 1, dataOffset);   // StripOffsets
    writeTag(277, 3, 1, 3);            // SamplesPerPixel = 3
    writeTag(278, 4, 1, h);            // RowsPerStrip
    writeTag(279, 4, 1, pixelBytes);   // StripByteCounts
    writeTag(282, 5, 1, xResOffset);   // XResolution
    writeTag(283, 5, 1, yResOffset);   // YResolution
    writeTag(296, 3, 1, 2);            // ResolutionUnit = 2 (Inch)
    dv.setUint32(pos, 0, true);        // Next IFD offset = 0

    // Extra tag payloads
    dv.setUint16(bpsOffset, 8, true);
    dv.setUint16(bpsOffset + 2, 8, true);
    dv.setUint16(bpsOffset + 4, 8, true);
    dv.setUint32(xResOffset, dpi * 1000, true);
    dv.setUint32(xResOffset + 4, 1000, true);
    dv.setUint32(yResOffset, dpi * 1000, true);
    dv.setUint32(yResOffset + 4, 1000, true);

    // RGB pixels (composite against white if transparent)
    let j = dataOffset;
    for (let i = 0; i < rgba.length; i += 4) {
      const a = rgba[i + 3] / 255;
      if (a >= 0.999) {
        u8[j++] = rgba[i]; u8[j++] = rgba[i + 1]; u8[j++] = rgba[i + 2];
      } else {
        u8[j++] = Math.round(rgba[i] * a + 255 * (1 - a));
        u8[j++] = Math.round(rgba[i + 1] * a + 255 * (1 - a));
        u8[j++] = Math.round(rgba[i + 2] * a + 255 * (1 - a));
      }
    }
    return new Blob([buf], { type: 'image/tiff' });
  }

  return { decode, encodeRgbTiff };
})();
