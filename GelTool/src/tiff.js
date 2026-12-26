// Pure JavaScript 8/16/32-bit TIFF Decoder (Uncompressed, PackBits, Deflate, Predictor 2, Strips & Tiles)
// 纯 JS 8/16/32-bit TIFF 解码器（支持无压缩、PackBits、Deflate、水平预测与条带/瓦片存储）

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
    const predictor = tags[317] || 1;
    const sampleFormatRaw = tags[339] || 1;
    const sampleFormat = Array.isArray(sampleFormatRaw) ? sampleFormatRaw[0] : sampleFormatRaw;

    if (!width || !height) throw new Error('Missing TIFF dimensions');
    if (![8, 16, 32].includes(bps)) throw new Error(`Unsupported BitsPerSample: ${bps}`);

    const bytesPerSample = bps / 8;
    const rowBytes = width * spp * bytesPerSample;
    const rawPixels = new Uint8Array(height * rowBytes);

    const decompressBlock = async (slice) => {
      if (compression === 1) return slice;
      if (compression === 32773) return decodePackBits(slice);
      if (compression === 8 || compression === 32946) return await inflateBytes(slice);
      throw new Error(`Unsupported TIFF compression: ${compression}`);
    };

    const undoHorizontalPredictor = (buf, w, rows) => {
      if (predictor !== 2) return;
      if (bps === 8) {
        for (let r = 0; r < rows; r++) {
          const base = r * w * spp;
          for (let x = spp; x < w * spp; x++) {
            buf[base + x] = (buf[base + x] + buf[base + x - spp]) & 0xff;
          }
        }
      } else if (bps === 16) {
        const dvB = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
        for (let r = 0; r < rows; r++) {
          const base = r * w * spp;
          for (let x = spp; x < w * spp; x++) {
            const cur = dvB.getUint16((base + x) * 2, le);
            const prev = dvB.getUint16((base + x - spp) * 2, le);
            dvB.setUint16((base + x) * 2, (cur + prev) & 0xffff, le);
          }
        }
      }
    };

    if (tags[273]) {
      const offsets = Array.isArray(tags[273]) ? tags[273] : [tags[273]];
      const counts = Array.isArray(tags[279]) ? tags[279] : [tags[279]];
      const rowsPerStrip = tags[278] || height;
      let dstRow = 0;
      for (let s = 0; s < offsets.length && dstRow < height; s++) {
        const off = offsets[s];
        const cnt = counts[s] || (bytes.length - off);
        const stripData = await decompressBlock(bytes.subarray(off, off + cnt));
        const rowsHere = Math.min(rowsPerStrip, height - dstRow);
        undoHorizontalPredictor(stripData, width, rowsHere);
        const copyLen = Math.min(rowsHere * rowBytes, stripData.length);
        rawPixels.set(stripData.subarray(0, copyLen), dstRow * rowBytes);
        dstRow += rowsHere;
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
        const tileData = await decompressBlock(bytes.subarray(offsets[tIdx], offsets[tIdx] + counts[tIdx]));
        undoHorizontalPredictor(tileData, tw, th);
        const copyW = Math.min(tw, width - tx);
        const copyH = Math.min(th, height - ty);
        for (let r = 0; r < copyH; r++) {
          const srcStart = r * tw * spp * bytesPerSample;
          const dstStart = ((ty + r) * width + tx) * spp * bytesPerSample;
          rawPixels.set(tileData.subarray(srcStart, srcStart + copyW * spp * bytesPerSample), dstStart);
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
      if (bps === 16) return dvRaw.getUint16(byteIdx, le) / 65535;
      if (bps === 32 && sampleFormat === 3) return dvRaw.getFloat32(byteIdx, le);
      return dvRaw.getUint32(byteIdx, le) / 4294967295;
    };

    const isColor = photometric === 2 && spp >= 3;
    const invertPhoto = photometric === 0;

    for (let i = 0; i < totalPx; i++) {
      const base = i * spp * bytesPerSample;
      if (isColor) {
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

  return { decode };
})();
