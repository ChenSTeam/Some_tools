// Application State, Presets, Ladder Templates, Multi-Channel Config & Undo/Redo Stack

const GELTOOL_VERSION = 'v1.0.0';
const PT_PER_MM = 72 / 25.4;
function mmToPt(mm) { return +(Number(mm || 0) * PT_PER_MM).toFixed(2); }
function ptToMm(pt) { return +(Number(pt || 0) / PT_PER_MM).toFixed(2); }

const LADDER_PRESETS = {
  'DL2000': { unit: 'bp', bands: [2000, 1000, 750, 500, 250, 100] },
  'DL5000': { unit: 'bp', bands: [5000, 3000, 2000, 1500, 1000, 750, 500, 250, 100] },
  '100 bp Ladder': { unit: 'bp', bands: [1500, 1200, 1000, 900, 800, 700, 600, 500, 400, 300, 200, 100] },
  '1 kb Ladder': { unit: 'kb', bands: [10, 8, 6, 5, 4, 3, 2, 1.5, 1, 0.5, 0.25] },
  'DL15000': { unit: 'bp', bands: [15000, 10000, 7500, 5000, 2500, 1000, 250] },
  'Protein 10-180': { unit: 'kDa', bands: [180, 130, 100, 70, 55, 40, 35, 25, 15, 10] },
  'Protein 10-250': { unit: 'kDa', bands: [250, 150, 100, 75, 50, 37, 25, 20, 15, 10] },
  'Protein 15-130': { unit: 'kDa', bands: [130, 100, 70, 55, 40, 35, 25, 15] },
  'Custom': { unit: 'kDa', bands: [100, 70, 55, 35, 25] }
};

const CHANNEL_COLORS = ['#00ff55', '#ff2e4c', '#00d4ff', '#d946ef', '#facc15', '#3b82f6', '#ffffff'];
const GROUP_COLORS = ['#f59e0b', '#3b82f6', '#10b981', '#ec4899', '#8b5cf6', '#06b6d4', '#ef4444'];
const SUBBAND_COLORS = ['#14b8a6', '#3b82f6', '#f59e0b', '#ec4899', '#8b5cf6', '#22c55e', '#f97316', '#06b6d4'];

const GEL_PRESETS = {
  'dna-dark': {
    channel: 'lum', lut: 'none', invert: false,
    bgColor: '#000000', borderColor: '#444444', borderWidth: 0.75, textColor: '#ffffff'
  },
  'dna-inv': {
    channel: 'lum', lut: 'none', invert: true,
    bgColor: '#ffffff', borderColor: '#111111', borderWidth: 0.75, textColor: '#111111'
  },
  'coomassie': {
    channel: 'r', lut: 'none', invert: false,
    bgColor: '#ffffff', borderColor: '#111111', borderWidth: 0.75, textColor: '#111111'
  },
  'coomassie-color': {
    channel: 'orig', lut: 'none', invert: false,
    bgColor: '#ffffff', borderColor: '#111111', borderWidth: 0.75, textColor: '#111111'
  },
  'wb': {
    channel: 'lum', lut: 'none', invert: false,
    bgColor: '#ffffff', borderColor: '#111111', borderWidth: 0.75, textColor: '#111111'
  },
  'sybr': {
    channel: 'lum', lut: 'green', invert: false,
    bgColor: '#000000', borderColor: '#334155', borderWidth: 0.75, textColor: '#ffffff'
  },
  'etbr': {
    channel: 'lum', lut: 'orange', invert: false,
    bgColor: '#000000', borderColor: '#334155', borderWidth: 0.75, textColor: '#ffffff'
  },
  'fire': {
    channel: 'lum', lut: 'fire', invert: false,
    bgColor: '#000000', borderColor: '#334155', borderWidth: 0.75, textColor: '#ffffff'
  }
};

function createDefaultAdjust() {
  return {
    preset: 'dna-inv',
    channel: 'orig',
    lut: 'none',
    black: 0,
    white: 100,
    gamma: 1.0,
    brightness: 0,
    contrast: 0,
    invert: false,
    bgFlatten: false,
    bgStrength: 65,
    bgRadius: 55,
    rotateDeg: 0,
    rotate90: 0,
    flipH: false,
    flipV: false,
    crop: { x: 0, y: 0, w: 1, h: 1 }
  };
}

function createDefaultMarkerRef() {
  return {
    enabled: false,
    opacity: 0.45,
    blend: 'multiply', // 'multiply' | 'screen' | 'source-over'
    offsetX: 0,
    offsetY: 0,
    hideOnExport: true,
    fileName: ''
  };
}

function createDefaultState() {
  return {
    adjust: createDefaultAdjust(),
    markerRef: createDefaultMarkerRef(),
    multichannel: {
      enabled: false,
      layout: 'horizontal', // 'merge' | 'horizontal' | 'vertical' | 'grid'
      blend: 'screen',      // 'screen' | 'max' | 'multiply'
      showMerge: true,
      showTitles: true,
      gap: 6,
      titleFontSize: 7,
      titleOffsetY: 0,
      channels: [] // { id, name, color, visible, black, white, gain, invert, offsetX, offsetY }
    },
    wbStack: {
      enabled: false,
      activePanelId: null,
      targetWidthMm: 45, // 45 mm blot strip -> ~60-65 mm total figure (1/4–1/3 A4)
      gap: 6,
      titlePos: 'bottom', // 'bottom' | 'left' | 'right' | 'top' | 'none'
      titleFontSize: 7,
      titleBold: false,
      titleOffsetX: 0,
      titleOffsetY: 0,
      lockCropAspect: false,
      unitTopOnly: true,
      panels: [] // { id, title, visible, adjust, markerRef, markers }
    },
    layout: {
      coordUnit: 'pt',
      printWidthMm: 65, // ~1/3 A4 default physical print width
      autoMargin: true,
      extraPadding: 6,
      marginTop: 28,
      marginBottom: 12,
      marginLeft: 34,
      marginRight: 34,
      bgColor: '#ffffff',
      borderWidth: 0.75,
      borderColor: '#111111',
      fontFamily: 'Arial, Helvetica, sans-serif',
      textColor: '#111111'
    },
    lanes: {
      enabled: false,
      count: 8,
      startX: 0.08,
      endX: 0.92,
      customX: null,
      labels: ['M', '1', '2', '3', '4', '5', '6', '7'],
      position: 'belowMatrix', // 'belowMatrix' | 'aboveMatrix' | 'bottom'
      angle: 0,
      fontSize: 7,
      bold: true,
      offsetY: 0,
      alignMode: 'single', // 'single' | 'all'
      showGuides: false,
      labelOffsets: {} // optional per-lane { [idx]: { dx, dy } }
    },
    matrix: {
      enabled: false,
      rows: [],
      fontSize: 7,
      rowHeight: 10,
      showDivider: true,
      showRowLines: false,
      titleAlign: 'right', // 'right' | 'left'
      offsetY: 0,
      titleOffsetX: 0
    },
    brackets: [],
    markers: [],
    annotations: [],
    analysis: {
      measurements: [],
      densConfig: {
        source: 'raw',      // 'raw' | 'processed'
        bgMode: 'localTB',  // 'localTB' | 'localRing' | 'manualRoi' | 'baseline1D' | 'none'
        bgPadPx: 4,
        polarity: 'auto',   // 'auto' | 'dark' | 'bright'
        chartMode: 'profile', // 'profile' | 'bars'
        splitBands: true,   // Bio-Rad style multi-band peak detection inside each ROI
        peakSensitivity: 45 // 10..90
      },
      groups: [],
      activeGroupId: null,
      rois: [],
      refRoiId: null
    }
  };
}

let appState = createDefaultState();

const uiState = {
  tool: 'select',
  showGrid: false,
  compareRaw: false,
  compareSplit: 0.5,
  zoom: 1,
  panX: 0,
  panY: 0,
  activeMarkerId: null,
  selectedAnnoId: null,
  selectedRoiId: null,
  selectedBandId: null,
  activeDragGuideY: null,
  activeDragLaneIdx: null,
  hoverHit: null,
  densDrawBgMode: false,
  lockedCropRatio: null,
  tempCrop: null,
  theme: 'dark',
  exportFormat: 'png'
};

const HistoryManager = (() => {
  const stack = [];
  let idx = -1;
  const MAX = 60;
  const listeners = [];

  function cloneState(s) { return JSON.parse(JSON.stringify(s)); }

  function formatTime(d) {
    const p = (n) => String(n).padStart(2, '0');
    return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
  }

  function notify() {
    updateButtons();
    const snap = getEntries();
    for (const fn of listeners) {
      try { fn(snap); } catch {}
    }
  }

  function push(state, label) {
    if (idx < stack.length - 1) stack.splice(idx + 1);
    const fallback = (typeof t === 'function') ? t('histEdit') : 'Edit';
    stack.push({
      id: uid('h'),
      state: cloneState(state),
      label: label || fallback,
      time: formatTime(new Date())
    });
    if (stack.length > MAX) stack.shift();
    else idx++;
    notify();
  }

  function clear() { stack.length = 0; idx = -1; notify(); }

  function undo() {
    if (idx <= 0) return null;
    idx--;
    notify();
    return cloneState(stack[idx].state);
  }

  function redo() {
    if (idx >= stack.length - 1) return null;
    idx++;
    notify();
    return cloneState(stack[idx].state);
  }

  function jumpTo(targetIdx) {
    if (targetIdx < 0 || targetIdx >= stack.length || targetIdx === idx) return null;
    idx = targetIdx;
    notify();
    return cloneState(stack[idx].state);
  }

  function getEntries() {
    return {
      entries: stack.map((e, i) => ({ id: e.id, index: i, label: e.label, time: e.time })),
      currentIndex: idx,
      total: stack.length
    };
  }

  function onChange(fn) {
    if (typeof fn === 'function') listeners.push(fn);
  }

  function updateButtons() {
    const u = document.getElementById('btnUndo');
    const r = document.getElementById('btnRedo');
    const badge = document.getElementById('historyBadgeCount');
    if (u) u.disabled = idx <= 0;
    if (r) r.disabled = idx >= stack.length - 1;
    if (badge) badge.textContent = stack.length > 0 ? `${idx + 1}/${stack.length}` : '0';
  }

  return { push, clear, undo, redo, jumpTo, getEntries, onChange, updateButtons };
})();

// Resolve active editing target: either the focused WB panel (in WB Stack mode) or the root single gel
function getActiveEditTarget(state) {
  const wb = state && state.wbStack;
  if (wb && wb.enabled && Array.isArray(wb.panels) && wb.panels.length > 0) {
    let p = wb.panels.find(x => x.id === wb.activePanelId);
    if (!p) { p = wb.panels[0]; wb.activePanelId = p.id; }
    if (!p.adjust) p.adjust = createDefaultAdjust();
    if (!p.markerRef) p.markerRef = createDefaultMarkerRef();
    if (!Array.isArray(p.markers)) p.markers = [];
    return {
      isWbPanel: true,
      key: p.id,
      markerRefKey: p.id,
      label: p.title || p.id,
      panel: p,
      adjust: p.adjust,
      markerRef: p.markerRef,
      markers: p.markers
    };
  }
  if (state && !state.markerRef) state.markerRef = createDefaultMarkerRef();
  return {
    isWbPanel: false,
    key: 'main',
    markerRefKey: 'main',
    label: 'Main',
    panel: null,
    adjust: state.adjust,
    markerRef: state.markerRef,
    markers: state.markers
  };
}

// Remap all gel-anchored normalized coordinates (Markers, Lanes, ROIs, Measurements, Annotations)
// when cropping or resetting crop so physical positions on the gel NEVER shift!
function remapCoordinatesForCrop(state, oldCrop, newCrop, targetPanel = null) {
  const ox = oldCrop?.x ?? 0, oy = oldCrop?.y ?? 0;
  const ow = Math.max(1e-5, oldCrop?.w ?? 1), oh = Math.max(1e-5, oldCrop?.h ?? 1);
  const nx = newCrop?.x ?? 0, ny = newCrop?.y ?? 0;
  const nw = Math.max(1e-5, newCrop?.w ?? 1), nh = Math.max(1e-5, newCrop?.h ?? 1);

  if (Math.abs(ox - nx) < 1e-6 && Math.abs(oy - ny) < 1e-6 && Math.abs(ow - nw) < 1e-6 && Math.abs(oh - nh) < 1e-6) {
    return;
  }

  const mapX = (u) => (ox + u * ow - nx) / nw;
  const mapY = (v) => (oy + v * oh - ny) / nh;
  const scaleW = ow / nw;
  const scaleH = oh / nh;

  // If cropping a single WB panel inside WB Stack mode, only remap THAT panel's markers!
  if (targetPanel) {
    for (const mk of (targetPanel.markers || [])) {
      for (const b of (mk.bands || [])) {
        if (Number.isFinite(b.y)) b.y = +mapY(b.y).toFixed(5);
      }
    }
    return;
  }

  // 1. Markers (keep exact physical Y without clamping so calibration & un-crop remain lossless)
  for (const mk of (state.markers || [])) {
    for (const b of (mk.bands || [])) {
      if (Number.isFinite(b.y)) b.y = +mapY(b.y).toFixed(5);
    }
  }

  // 2. Lanes (keep lane labels & matrix aligned over physical lanes)
  if (state.lanes) {
    const curXs = getLanePositions(state.lanes);
    if (state.lanes.customX && state.lanes.customX.length === curXs.length) {
      state.lanes.customX = state.lanes.customX.map(u => +mapX(u).toFixed(5));
    } else {
      state.lanes.startX = +mapX(state.lanes.startX).toFixed(5);
      state.lanes.endX = +mapX(state.lanes.endX).toFixed(5);
    }
  }

  // 3. Band size measurements
  for (const m of (state.analysis?.measurements || [])) {
    m.x = mapX(m.x);
    m.y = mapY(m.y);
  }

  // 4. Densitometry ROIs
  for (const r of (state.analysis?.rois || [])) {
    r.x = mapX(r.x);
    r.y = mapY(r.y);
    r.w = r.w * scaleW;
    r.h = r.h * scaleH;
  }

  // 5. Free annotations
  for (const an of (state.annotations || [])) {
    const oldX2 = an.x2, oldY2 = an.y2;
    an.x = mapX(an.x);
    an.y = mapY(an.y);
    if (oldX2 !== undefined) {
      if (an.type === 'pointer' && oldX2 > 1) an.x2 = 1 + (oldX2 - 1) * scaleW;
      else if (an.type === 'pointer' && oldX2 < 0) an.x2 = oldX2 * scaleW;
      else an.x2 = mapX(oldX2);
    }
    if (oldY2 !== undefined) an.y2 = mapY(oldY2);
  }
}

function uid(prefix = 'id') {
  return prefix + '_' + Math.random().toString(36).slice(2, 8);
}

function getLanePositions(lanes) {
  const n = Math.max(1, lanes.count);
  if (lanes.customX && lanes.customX.length === n) return lanes.customX;
  const arr = [];
  for (let i = 0; i < n; i++) {
    arr.push(n === 1 ? 0.5 : lanes.startX + (lanes.endX - lanes.startX) * (i / (n - 1)));
  }
  return arr;
}

// Render crisp balanced minus sign for '-' while keeping '' truly blank
// 将 '-' 显示为视觉对称的减号 '−'，空字符串 '' 保持空白不绘制
function formatMatrixCell(val) {
  if (val === undefined || val === null) return '';
  const s = String(val).trim();
  if (s === '') return '';
  if (s === '-') return '−';
  return s;
}

// Append crisp CJK fallbacks so Chinese lane/matrix/marker labels render cleanly across Canvas, PNG & SVG
function resolveRenderFont(fontFam) {
  const base = fontFam || 'Arial, Helvetica, sans-serif';
  if (/YaHei|PingFang|SimSun|Noto Sans SC|Source Han/i.test(base)) return base;
  if (/Times|serif/i.test(base) && !/sans-serif/i.test(base)) {
    return `${base}, 'Songti SC', 'SimSun', serif`;
  }
  return `${base}, 'PingFang SC', 'Microsoft YaHei', 'Noto Sans SC', sans-serif`;
}
