// Application State, Presets, Ladder Templates, Multi-Channel Config & Undo/Redo Stack

const GELTOOL_VERSION = 'v1.0.0';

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

const GEL_PRESETS = {
  'dna-dark': {
    channel: 'lum', lut: 'none', invert: false,
    bgColor: '#000000', borderColor: '#444444', borderWidth: 1, textColor: '#ffffff'
  },
  'dna-inv': {
    channel: 'lum', lut: 'none', invert: true,
    bgColor: '#ffffff', borderColor: '#111111', borderWidth: 1, textColor: '#111111'
  },
  'coomassie': {
    channel: 'r', lut: 'none', invert: false,
    bgColor: '#ffffff', borderColor: '#111111', borderWidth: 1, textColor: '#111111'
  },
  'coomassie-color': {
    channel: 'orig', lut: 'none', invert: false,
    bgColor: '#ffffff', borderColor: '#111111', borderWidth: 1, textColor: '#111111'
  },
  'wb': {
    channel: 'lum', lut: 'none', invert: false,
    bgColor: '#ffffff', borderColor: '#111111', borderWidth: 1, textColor: '#111111'
  },
  'sybr': {
    channel: 'lum', lut: 'green', invert: false,
    bgColor: '#000000', borderColor: '#334155', borderWidth: 1, textColor: '#ffffff'
  },
  'etbr': {
    channel: 'lum', lut: 'orange', invert: false,
    bgColor: '#000000', borderColor: '#334155', borderWidth: 1, textColor: '#ffffff'
  },
  'fire': {
    channel: 'lum', lut: 'fire', invert: false,
    bgColor: '#000000', borderColor: '#334155', borderWidth: 1, textColor: '#ffffff'
  }
};

function createDefaultState() {
  return {
    adjust: {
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
    },
    multichannel: {
      enabled: false,
      layout: 'horizontal', // 'merge' | 'horizontal' | 'vertical' | 'grid'
      blend: 'screen',      // 'screen' | 'max' | 'multiply'
      showMerge: true,
      showTitles: true,
      gap: 18,
      titleFontSize: 13,
      channels: [] // { id, name, color, visible, black, white, gain, invert, offsetX, offsetY }
    },
    layout: {
      autoMargin: true,
      extraPadding: 16,
      marginTop: 72,
      marginBottom: 28,
      marginLeft: 90,
      marginRight: 90,
      bgColor: '#ffffff',
      borderWidth: 1,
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
      fontSize: 14,
      bold: true
    },
    matrix: {
      enabled: false,
      rows: [],
      fontSize: 13,
      rowHeight: 22,
      showDivider: true,
      showRowLines: false,
      titleAlign: 'right' // 'right' | 'left'
    },
    brackets: [],
    markers: [],
    annotations: [],
    analysis: {
      measurements: [],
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
  activeDragGuideY: null,
  tempCrop: null,
  theme: 'dark',
  exportFormat: 'png'
};

const HistoryManager = (() => {
  const stack = [];
  let idx = -1;
  const MAX = 45;

  function cloneState(s) { return JSON.parse(JSON.stringify(s)); }

  function push(state) {
    if (idx < stack.length - 1) stack.splice(idx + 1);
    stack.push(cloneState(state));
    if (stack.length > MAX) stack.shift();
    else idx++;
    updateButtons();
  }

  function clear() { stack.length = 0; idx = -1; updateButtons(); }

  function undo() {
    if (idx <= 0) return null;
    idx--;
    updateButtons();
    return cloneState(stack[idx]);
  }

  function redo() {
    if (idx >= stack.length - 1) return null;
    idx++;
    updateButtons();
    return cloneState(stack[idx]);
  }

  function updateButtons() {
    const u = document.getElementById('btnUndo');
    const r = document.getElementById('btnRedo');
    if (u) u.disabled = idx <= 0;
    if (r) r.disabled = idx >= stack.length - 1;
  }

  return { push, clear, undo, redo, updateButtons };
})();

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
