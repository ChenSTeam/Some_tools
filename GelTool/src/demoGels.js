// Built-in Synthetic Lab Gels (DNA Agarose, SDS-PAGE Coomassie, Western Blot ECL, Dual-Color Fluorescence)
// 内置合成示例胶图生成器（DNA 琼脂糖胶、SDS-PAGE 考马斯亮蓝、Western Blot、双色荧光多通道拼图）

const DemoGels = (() => {
  function mulberry32(seed) {
    return function() {
      let t = (seed += 0x6D2B79F5);
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function gaussianBand(x, y, cx, cy, halfW, sigmaY, intensity, smile = 0) {
    const dx = Math.abs(x - cx);
    const edgeSmile = smile * Math.pow(Math.min(1, dx / (halfW + 1e-5)), 2);
    const dy = y - (cy + edgeSmile);
    let hx = 1;
    if (dx > halfW * 0.72) {
      const t = (dx - halfW * 0.72) / (halfW * 0.38);
      hx = Math.exp(-t * t * 2.2);
    }
    if (hx < 0.002) return 0;
    const vy = Math.exp(-(dy * dy) / (2 * sigmaY * sigmaY));
    return intensity * hx * vy;
  }

  function generateDNA() {
    const w = 960, h = 600;
    const r = new Float32Array(w * h);
    const g = new Float32Array(w * h);
    const b = new Float32Array(w * h);
    const rand = mulberry32(202612);

    const laneCount = 10;
    const startX = 0.09, endX = 0.91;
    const laneX = [];
    for (let i = 0; i < laneCount; i++) {
      laneX.push((startX + (endX - startX) * (i / (laneCount - 1))) * w);
    }
    const halfW = (w * (endX - startX) / (laneCount - 1)) * 0.34;

    const bpToY = (bp) => {
      const logMax = Math.log10(2000), logMin = Math.log10(100);
      const frac = (logMax - Math.log10(bp)) / (logMax - logMin);
      return (0.21 + frac * 0.63) * h;
    };

    const dl2000 = [
      { bp: 2000, inten: 0.72, sig: 3.6 },
      { bp: 1000, inten: 0.74, sig: 3.7 },
      { bp: 750,  inten: 0.96, sig: 4.3 },
      { bp: 500,  inten: 0.70, sig: 4.0 },
      { bp: 250,  inten: 0.62, sig: 4.6 },
      { bp: 100,  inten: 0.50, sig: 5.5 }
    ];

    const sampleBands = [
      [],
      [{ bp: 860, inten: 0.88, sig: 4.2 }, { bp: 62, inten: 0.14, sig: 8 }],
      [{ bp: 860, inten: 0.82, sig: 4.1 }, { bp: 62, inten: 0.13, sig: 8 }],
      [{ bp: 510, inten: 0.86, sig: 4.3 }, { bp: 62, inten: 0.15, sig: 8 }],
      [{ bp: 510, inten: 0.79, sig: 4.2 }, { bp: 860, inten: 0.18, sig: 4.0 }, { bp: 62, inten: 0.14, sig: 8 }],
      [{ bp: 1320, inten: 0.92, sig: 3.9 }, { bp: 860, inten: 0.32, sig: 4.0 }, { bp: 62, inten: 0.12, sig: 8 }],
      [{ bp: 1320, inten: 0.89, sig: 3.9 }, { bp: 860, inten: 0.35, sig: 4.0 }, { bp: 62, inten: 0.12, sig: 8 }],
      [{ bp: 680, inten: 0.76, sig: 4.2 }, { bp: 340, inten: 0.58, sig: 4.8 }, { bp: 62, inten: 0.16, sig: 8 }],
      [{ bp: 680, inten: 0.80, sig: 4.2 }, { bp: 340, inten: 0.61, sig: 4.8 }, { bp: 62, inten: 0.16, sig: 8 }],
      [{ bp: 62, inten: 0.18, sig: 8.5 }]
    ];

    for (let y = 0; y < h; y++) {
      const yn = y / h;
      for (let x = 0; x < w; x++) {
        const xn = x / w;
        const distC = Math.hypot((xn - 0.52) * 1.1, (yn - 0.58) * 1.15);
        let val = 0.085 + 0.055 * Math.exp(-distC * distC * 2.1) + 0.025 * yn + (rand() - 0.5) * 0.028;

        if (y > h * 0.05 && y < h * 0.115) {
          for (let li = 0; li < laneCount; li++) {
            const dx = Math.abs(x - laneX[li]);
            const dy = Math.abs(y - h * 0.082);
            if (dx < halfW * 0.92 && dy < 7) {
              val -= 0.035 * (1 - dy / 7);
              if (dy > 4.5 && dy < 6.8) val += 0.04;
            }
          }
        }

        const gelSmile = 7 * Math.pow((xn - 0.5) * 2, 2);
        if (Math.abs(x - laneX[0]) < halfW * 1.45) {
          for (const bnd of dl2000) {
            val += gaussianBand(x, y, laneX[0], bpToY(bnd.bp) + gelSmile, halfW, bnd.sig, bnd.inten, 1.4);
          }
        }
        for (let li = 1; li < laneCount; li++) {
          if (Math.abs(x - laneX[li]) < halfW * 1.45) {
            for (const bnd of sampleBands[li]) {
              val += gaussianBand(x, y, laneX[li], bpToY(bnd.bp) + gelSmile, halfW, bnd.sig, bnd.inten, 1.2);
            }
          }
        }
        val = Math.max(0, Math.min(1, val));
        const idx = y * w + x;
        r[idx] = val; g[idx] = val; b[idx] = val;
      }
    }

    return {
      image: { width: w, height: h, r, g, b, bitDepth: 16, rawMax: 65535, isGrayscale: true, fileName: 'Demo_DNA_Agarose_EtBr.tif' },
      setup: {
        preset: 'dna-dark',
        layout: { printWidthMm: 78 },
        lanes: {
          enabled: true, count: 10, startX, endX, fontSize: 7,
          labels: ['M', 'WT-1', 'WT-2', 'KO-1', 'KO-2', 'OE-1', 'OE-2', 'Mut-1', 'Mut-2', 'NTC']
        },
        markers: [{
          id: 'mk_dna_1', side: 'left', unit: 'bp', presetName: 'DL2000',
          fontSize: 7, tickLength: 3, color: '#ffffff', showUnitHeader: true,
          bands: dl2000.map((b, i) => ({
            id: 'mb_' + i, value: b.bp, label: String(b.bp),
            y: (bpToY(b.bp) + 7 * Math.pow((startX - 0.5) * 2, 2)) / h
          }))
        }],
        brackets: [
          { id: 'br_1', startLane: 1, endLane: 2, label: 'Wild-Type', rowLevel: 0, color: '#ffffff', fontSize: 7 },
          { id: 'br_2', startLane: 3, endLane: 4, label: 'Knockout', rowLevel: 0, color: '#ffffff', fontSize: 7 },
          { id: 'br_3', startLane: 5, endLane: 6, label: 'Overexpr.', rowLevel: 0, color: '#ffffff', fontSize: 7 }
        ]
      }
    };
  }

  function generateProtein() {
    const w = 900, h = 680;
    const r = new Float32Array(w * h);
    const g = new Float32Array(w * h);
    const b = new Float32Array(w * h);
    const rand = mulberry32(99104);

    const laneCount = 8;
    const startX = 0.10, endX = 0.90;
    const laneX = [];
    for (let i = 0; i < laneCount; i++) {
      laneX.push((startX + (endX - startX) * (i / (laneCount - 1))) * w);
    }
    const halfW = (w * (endX - startX) / (laneCount - 1)) * 0.35;

    const kdaToY = (kda) => {
      const logMax = Math.log10(180), logMin = Math.log10(10);
      const frac = (logMax - Math.log10(kda)) / (logMax - logMin);
      return (0.11 + frac * 0.80) * h;
    };

    const markerBands = [
      { kda: 180, inten: 0.56, sig: 3.4 }, { kda: 130, inten: 0.62, sig: 3.5 },
      { kda: 100, inten: 0.65, sig: 3.5 }, { kda: 70,  inten: 0.88, sig: 4.3 },
      { kda: 55,  inten: 0.64, sig: 3.7 }, { kda: 40,  inten: 0.66, sig: 3.8 },
      { kda: 35,  inten: 0.60, sig: 3.8 }, { kda: 25,  inten: 0.65, sig: 4.2 },
      { kda: 15,  inten: 0.58, sig: 4.6 }, { kda: 10,  inten: 0.52, sig: 5.0 }
    ];

    const hostKda = [145, 112, 92, 81, 66, 59, 46, 38, 31, 27, 22, 18, 13];
    const targetKda = 52;

    for (let y = 0; y < h; y++) {
      const yn = y / h;
      for (let x = 0; x < w; x++) {
        const xn = x / w;
        let stain = 0.08 + 0.03 * Math.sin(xn * 3.1) * Math.cos(yn * 2.2) + (rand() - 0.5) * 0.022;
        if (Math.abs(x - laneX[0]) < halfW * 1.45) {
          for (const mb of markerBands) {
            stain += gaussianBand(x, y, laneX[0], kdaToY(mb.kda), halfW, mb.sig, mb.inten, 1.0);
          }
        }
        const hostWeights = [0, 0.72, 0.75, 0.45, 0.68, 0.62, 0.14, 0.04];
        const targetWeights = [0, 0.06, 0.88, 0.35, 0.82, 0.15, 0.18, 0.94];
        for (let li = 1; li < laneCount; li++) {
          if (Math.abs(x - laneX[li]) < halfW * 1.45) {
            const hw = hostWeights[li];
            if (hw > 0.02) {
              const dx = Math.abs(x - laneX[li]);
              const hx = dx < halfW * 0.85 ? 1 : Math.exp(-Math.pow((dx - halfW * 0.85) / (halfW * 0.3), 2));
              if (yn > 0.12 && yn < 0.90) stain += hw * 0.075 * hx;
              for (let hi = 0; hi < hostKda.length; hi++) {
                const hk = hostKda[hi];
                const varInten = (0.18 + 0.16 * ((hi * 37) % 10) / 10) * hw;
                stain += gaussianBand(x, y, laneX[li], kdaToY(hk), halfW, 3.6, varInten, 0.8);
              }
            }
            const tw = targetWeights[li];
            stain += gaussianBand(x, y, laneX[li], kdaToY(targetKda), halfW, tw > 0.7 ? 5.2 : 4.0, tw, 1.4);
            if (li === 7) stain += gaussianBand(x, y, laneX[li], kdaToY(28), halfW, 3.5, 0.10, 0.6);
          }
        }
        stain = Math.max(0, Math.min(1.15, stain));
        const idx = y * w + x;
        r[idx] = Math.max(0, Math.min(1, 0.86 - stain * 0.78));
        g[idx] = Math.max(0, Math.min(1, 0.91 - stain * 0.68));
        b[idx] = Math.max(0, Math.min(1, 0.96 - stain * 0.36));
      }
    }

    return {
      image: { width: w, height: h, r, g, b, bitDepth: 8, rawMax: 255, isGrayscale: false, fileName: 'Demo_SDS_PAGE_Coomassie.png' },
      setup: {
        preset: 'coomassie-color',
        layout: { printWidthMm: 68 },
        lanes: {
          enabled: true, count: 8, startX, endX, fontSize: 7,
          labels: ['M', 'Unind', 'Ind', 'Pellet', 'Sup', 'FT', 'Wash', 'Elution']
        },
        markers: [{
          id: 'mk_prot_1', side: 'left', unit: 'kDa', presetName: 'Protein 10-180',
          fontSize: 7, tickLength: 3, color: '#111111', showUnitHeader: true,
          bands: markerBands.map((b, i) => ({
            id: 'mp_' + i, value: b.kda, label: String(b.kda), y: kdaToY(b.kda) / h
          }))
        }],
        annotations: [{
          id: 'an_target_1', type: 'pointer', x: 0.95, y: kdaToY(targetKda) / h,
          x2: 1.04, y2: kdaToY(targetKda) / h,
          text: 'His-Target (52 kDa)', color: '#dc2626', strokeWidth: 0.9, fontSize: 7, bold: true
        }]
      }
    };
  }

  function generateWesternBlot() {
    const w = 840, h = 380;
    const r = new Float32Array(w * h);
    const g = new Float32Array(w * h);
    const b = new Float32Array(w * h);
    const rand = mulberry32(424242);

    const laneCount = 6;
    const startX = 0.12, endX = 0.88;
    const laneX = [];
    for (let i = 0; i < laneCount; i++) {
      laneX.push((startX + (endX - startX) * (i / (laneCount - 1))) * w);
    }
    const halfW = (w * (endX - startX) / (laneCount - 1)) * 0.30;

    const pTargetInten = [0.14, 0.32, 0.56, 0.78, 0.90, 0.22];
    const gapdhInten   = [0.76, 0.78, 0.75, 0.77, 0.74, 0.76];

    for (let y = 0; y < h; y++) {
      const yn = y / h;
      for (let x = 0; x < w; x++) {
        const xn = x / w;
        let bg = 0.92 - 0.05 * xn - 0.03 * yn + (rand() - 0.5) * 0.025;
        let signal = 0;
        for (let li = 0; li < laneCount; li++) {
          if (Math.abs(x - laneX[li]) < halfW * 1.6) {
            signal += gaussianBand(x, y, laneX[li], h * 0.36, halfW, 9.5, pTargetInten[li] * 0.82, 0.5);
            signal += gaussianBand(x, y, laneX[li], h * 0.72, halfW, 8.2, gapdhInten[li] * 0.76, 0.4);
          }
        }
        const v = Math.max(0, Math.min(1, bg - signal));
        const idx = y * w + x;
        r[idx] = v; g[idx] = v; b[idx] = v;
      }
    }

    return {
      image: { width: w, height: h, r, g, b, bitDepth: 16, rawMax: 65535, isGrayscale: true, fileName: 'Demo_WesternBlot_ECL.tif' },
      setup: {
        preset: 'wb',
        layout: { printWidthMm: 60 },
        lanes: {
          enabled: false, count: 6, startX, endX, position: 'bottom', fontSize: 7,
          labels: ['1', '2', '3', '4', '5', '6']
        },
        matrix: {
          enabled: true,
          fontSize: 7,
          rowHeight: 10,
          showDivider: true,
          showRowLines: false,
          titleAlign: 'right',
          rows: [
            { id: 'mx_1', title: 'Drug A', values: ['-', '+', '+', '+', '+', '+'] },
            { id: 'mx_2', type: 'text', title: 'Dose (μM)', values: ['', '0.5', '2', '5', '10', '10'] },
            { id: 'mx_3', title: 'Inhibitor', values: ['-', '-', '-', '-', '-', '+'] }
          ]
        },
        markers: [{
          id: 'mk_wb_1', side: 'left', unit: 'kDa', presetName: 'Custom',
          fontSize: 7, tickLength: 3, color: '#111111', showUnitHeader: true,
          bands: [
            { id: 'mw_1', value: 70, label: '70', y: 0.24 },
            { id: 'mw_2', value: 55, label: '55', y: 0.44 },
            { id: 'mw_3', value: 40, label: '40', y: 0.66 },
            { id: 'mw_4', value: 35, label: '35', y: 0.78 }
          ]
        }],
        annotations: [
          { id: 'an_wb_1', type: 'pointer', x: 0.96, y: 0.36, x2: 1.04, y2: 0.36, text: 'p-AKT (60 kDa)', color: '#111111', strokeWidth: 0.9, fontSize: 7, bold: true },
          { id: 'an_wb_2', type: 'pointer', x: 0.96, y: 0.72, x2: 1.04, y2: 0.72, text: 'GAPDH (37 kDa)', color: '#111111', strokeWidth: 0.9, fontSize: 7, bold: true }
        ]
      }
    };
  }

  // Dual-Color Multiplex Fluorescence Western Blot (Ch1 Green p-ERK + Ch2 Red Total ERK & Actin)
  function generateMultiChannel() {
    const w = 520, h = 340;
    const makeChannel = (seed, bandsPerLane, markerY) => {
      const arr = new Float32Array(w * h);
      const rand = mulberry32(seed);
      const laneCount = 6;
      const startX = 0.13, endX = 0.89;
      const laneX = Array.from({ length: laneCount }, (_, i) => (startX + (endX - startX) * (i / (laneCount - 1))) * w);
      const halfW = (w * (endX - startX) / (laneCount - 1)) * 0.32;

      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          let v = 0.045 + (rand() - 0.5) * 0.025;
          // Marker lane (lane 0)
          if (Math.abs(x - laneX[0]) < halfW * 1.45) {
            for (const m of markerY) {
              v += gaussianBand(x, y, laneX[0], m.y * h, halfW * 0.9, 3.6, m.i, 0.4);
            }
          }
          // Sample lanes 1..5
          for (let li = 1; li < laneCount; li++) {
            if (Math.abs(x - laneX[li]) < halfW * 1.5) {
              for (const b of bandsPerLane[li - 1]) {
                v += gaussianBand(x, y, laneX[li], b.y * h, halfW, b.sig, b.i, 0.5);
              }
            }
          }
          arr[y * w + x] = Math.max(0, Math.min(1, v));
        }
      }
      return {
        width: w, height: h, r: arr, g: arr.slice(), b: arr.slice(),
        bitDepth: 16, rawMax: 65535, isGrayscale: true
      };
    };

    // Ch1: p-ERK1/2 (44/42 kDa doublet) - Green 488
    const ch1Img = makeChannel(7701, [
      [{ y: 0.34, sig: 5.5, i: 0.15 }, { y: 0.42, sig: 5.2, i: 0.12 }],
      [{ y: 0.34, sig: 6.0, i: 0.52 }, { y: 0.42, sig: 5.6, i: 0.45 }],
      [{ y: 0.34, sig: 6.5, i: 0.88 }, { y: 0.42, sig: 6.0, i: 0.82 }],
      [{ y: 0.34, sig: 6.5, i: 0.95 }, { y: 0.42, sig: 6.0, i: 0.90 }],
      [{ y: 0.34, sig: 5.5, i: 0.24 }, { y: 0.42, sig: 5.2, i: 0.18 }]
    ], [{ y: 0.22, i: 0.45 }, { y: 0.48, i: 0.72 }, { y: 0.76, i: 0.45 }]);
    ch1Img.fileName = 'Ch1_pERK_488.tif';

    // Ch2: Total ERK1/2 (44/42 kDa, co-localized -> turns Yellow in Merge!) + β-Actin (37 kDa) - Red 647
    const ch2Img = makeChannel(8802, [
      [{ y: 0.34, sig: 6.0, i: 0.74 }, { y: 0.42, sig: 5.5, i: 0.70 }, { y: 0.74, sig: 7.5, i: 0.84 }],
      [{ y: 0.34, sig: 6.0, i: 0.72 }, { y: 0.42, sig: 5.5, i: 0.69 }, { y: 0.74, sig: 7.5, i: 0.82 }],
      [{ y: 0.34, sig: 6.0, i: 0.76 }, { y: 0.42, sig: 5.5, i: 0.71 }, { y: 0.74, sig: 7.5, i: 0.85 }],
      [{ y: 0.34, sig: 6.0, i: 0.73 }, { y: 0.42, sig: 5.5, i: 0.68 }, { y: 0.74, sig: 7.5, i: 0.81 }],
      [{ y: 0.34, sig: 6.0, i: 0.75 }, { y: 0.42, sig: 5.5, i: 0.70 }, { y: 0.74, sig: 7.5, i: 0.84 }]
    ], [{ y: 0.22, i: 0.60 }, { y: 0.48, i: 0.45 }, { y: 0.76, i: 0.65 }]);
    ch2Img.fileName = 'Ch2_TotalERK_Actin_647.tif';

    return {
      image: ch1Img,
      channelsData: [
        { id: 'ch_1', name: 'p-ERK1/2 (488)', color: '#00ff55', visible: true, black: 3, white: 92, gain: 1.0, invert: false, offsetX: 0, offsetY: 0, img: ch1Img },
        { id: 'ch_2', name: 'Total ERK + Actin (647)', color: '#ff2e4c', visible: true, black: 3, white: 92, gain: 1.0, invert: false, offsetX: 0, offsetY: 0, img: ch2Img }
      ],
      setup: {
        preset: 'dna-dark',
        layout: { printWidthMm: 42 },
        multichannel: {
          enabled: true,
          layout: 'horizontal',
          blend: 'screen',
          showMerge: true,
          showTitles: true,
          gap: 6,
          titleFontSize: 7
        },
        lanes: {
          enabled: true, count: 6, startX: 0.13, endX: 0.89, fontSize: 6.5,
          labels: ['M', 'Ctrl', '5m', '15m', '30m', '+Inh']
        },
        markers: [{
          id: 'mk_mc_1', side: 'left', unit: 'kDa', presetName: 'Custom',
          fontSize: 7, tickLength: 3, color: '#ffffff', showUnitHeader: true,
          bands: [
            { id: 'mmc_1', value: 55, label: '55', y: 0.22 },
            { id: 'mmc_2', value: 40, label: '40', y: 0.48 },
            { id: 'mmc_3', value: 35, label: '35', y: 0.76 }
          ]
        }],
        annotations: [
          { id: 'an_mc_1', type: 'pointer', x: 0.96, y: 0.38, x2: 1.03, y2: 0.38, text: 'p-ERK / t-ERK (44/42 kDa)', color: '#facc15', strokeWidth: 0.9, fontSize: 6.5, bold: true },
          { id: 'an_mc_2', type: 'pointer', x: 0.96, y: 0.74, x2: 1.03, y2: 0.74, text: 'β-Actin (37 kDa)', color: '#ff4d6d', strokeWidth: 0.9, fontSize: 6.5, bold: true }
        ]
      }
    };
  }

  // 5. Publication-Ready Multi-WB Stack Demo (anti-HA + anti-Tubulin + Prestained Marker Reference Photos!)
  function generateWbStack() {
    const w = 480, h = 148;
    const laneXs = [0.20, 0.50, 0.80];

    const makeWbStrip = (seed, bands, fileName) => {
      const rand = mulberry32(seed);
      const arr = new Float32Array(w * h);
      const halfW = 34;
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          let v = 0.945 + 0.015 * Math.sin(x / w * 3.2) + (rand() - 0.5) * 0.018;
          for (const b of bands) {
            const cx = laneXs[b.lane] * w;
            const cy = b.y * h;
            const d = gaussianBand(x, y, cx, cy, b.hw || halfW, b.sig || 7.5, b.dark, 0.45);
            v -= d;
          }
          arr[y * w + x] = Math.max(0.03, Math.min(1, v));
        }
      }
      return {
        width: w, height: h, r: arr, g: arr.slice(), b: arr.slice(),
        bitDepth: 16, rawMax: 65535, isGrayscale: true, fileName
      };
    };

    // Matching colorimetric white-light prestained protein ladder photo (55 kDa blue + 40 kDa pink/red on left edge!)
    const makeMarkerPhoto = (seed, y55, y40, fileName) => {
      const rand = mulberry32(seed);
      const r = new Float32Array(w * h);
      const g = new Float32Array(w * h);
      const b = new Float32Array(w * h);
      const mx = 0.06 * w;
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const base = 0.96 + (rand() - 0.5) * 0.012;
          let rv = base, gv = base, bv = base;
          // 55 kDa prestained blue band
          const d55 = gaussianBand(x, y, mx, y55 * h, 18, 4.5, 0.65, 0.25);
          rv -= d55 * 0.85; gv -= d55 * 0.45; bv -= d55 * 0.08;
          // 40 kDa prestained pink/orange reference band
          const d40 = gaussianBand(x, y, mx, y40 * h, 18, 4.5, 0.68, 0.25);
          rv -= d40 * 0.12; gv -= d40 * 0.72; bv -= d40 * 0.65;
          r[y * w + x] = Math.max(0, Math.min(1, rv));
          g[y * w + x] = Math.max(0, Math.min(1, gv));
          b[y * w + x] = Math.max(0, Math.min(1, bv));
        }
      }
      return { width: w, height: h, r, g, b, bitDepth: 8, rawMax: 255, isGrayscale: false, fileName };
    };

    const haImg = makeWbStrip(9101, [
      { lane: 0, y: 0.44, dark: 0.86, sig: 7.2 },
      { lane: 0, y: 0.62, dark: 0.22, sig: 5.5 },
      { lane: 2, y: 0.45, dark: 0.84, sig: 7.0 },
      { lane: 2, y: 0.62, dark: 0.18, sig: 5.2 }
    ], 'WB_anti-HA.tif');
    const haMkImg = makeMarkerPhoto(9102, 0.34, 0.78, 'Marker_anti-HA_Color.png');

    const tubImg = makeWbStrip(9201, [
      { lane: 0, y: 0.50, dark: 0.68, sig: 6.8, hw: 32 },
      { lane: 1, y: 0.51, dark: 0.72, sig: 6.5, hw: 32 },
      { lane: 2, y: 0.50, dark: 0.70, sig: 6.6, hw: 32 }
    ], 'WB_anti-Tubulin.tif');
    const tubMkImg = makeMarkerPhoto(9202, 0.32, 0.77, 'Marker_anti-Tubulin_Color.png');

    return {
      image: haImg,
      wbStackData: [
        {
          id: 'wb_p1', title: 'anti-HA', visible: true,
          img: haImg, markerRefImg: haMkImg,
          adjust: Object.assign(createDefaultAdjust(), { preset: 'wb', channel: 'lum', black: 2, white: 98 }),
          markerRef: Object.assign(createDefaultMarkerRef(), { enabled: false, opacity: 0.55, blend: 'multiply', hideOnExport: true, fileName: haMkImg.fileName }),
          markers: [{
            id: 'mk_wb1', side: 'left', unit: 'kDa', presetName: 'Custom',
            fontSize: 7, tickLength: 3, color: '#111111', showUnitHeader: true,
            bands: [
              { id: 'mwb1_1', value: 55, label: '55', y: 0.34 },
              { id: 'mwb1_2', value: 40, label: '40', y: 0.78 }
            ]
          }]
        },
        {
          id: 'wb_p2', title: 'anti-Tubulin', visible: true,
          img: tubImg, markerRefImg: tubMkImg,
          adjust: Object.assign(createDefaultAdjust(), { preset: 'wb', channel: 'lum', black: 2, white: 98 }),
          markerRef: Object.assign(createDefaultMarkerRef(), { enabled: false, opacity: 0.55, blend: 'multiply', hideOnExport: true, fileName: tubMkImg.fileName }),
          markers: [{
            id: 'mk_wb2', side: 'left', unit: 'kDa', presetName: 'Custom',
            fontSize: 7, tickLength: 3, color: '#111111', showUnitHeader: true,
            bands: [
              { id: 'mwb2_1', value: 55, label: '55', y: 0.32 },
              { id: 'mwb2_2', value: 40, label: '40', y: 0.77 }
            ]
          }]
        }
      ],
      setup: {
        preset: 'wb',
        wbStack: {
          enabled: true,
          activePanelId: 'wb_p1',
          targetWidthMm: 45,
          gap: 6,
          titlePos: 'bottom',
          titleFontSize: 7,
          titleBold: false,
          unitTopOnly: true
        },
        lanes: {
          enabled: false, count: 3, startX: 0.20, endX: 0.80,
          labels: ['WT', '162TAG-', '162TAG+'], fontSize: 7, bold: false
        },
        matrix: {
          enabled: true,
          fontSize: 7,
          rowHeight: 10.5,
          showDivider: false,
          showRowLines: false,
          titleAlign: 'right',
          rows: [
            { id: 'mxs_1', type: 'text', title: 'AURKA-HA', values: ['WT', '', ''] },
            { id: 'mxs_2', type: 'symbol', title: 'ThrKRS', values: ['-', '+', '+'] },
            { id: 'mxs_3', type: 'symbol', title: 'ThrK', values: ['-', '-', '+'] }
          ]
        },
        brackets: [
          { id: 'br_wb1', startLane: 1, endLane: 2, label: '162TAG', style: 'underline', rowLevel: 0, offsetX: 0, offsetY: 12.5, color: '#111111', fontSize: 7 }
        ],
        markers: [],
        annotations: []
      }
    };
  }

  return { generateDNA, generateProtein, generateWesternBlot, generateMultiChannel, generateWbStack };
})();
