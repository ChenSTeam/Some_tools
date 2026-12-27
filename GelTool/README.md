# GelTool (`v1.0.0`)

<p align="center">
  <a href="#english">English</a> | <a href="#中文">中文</a>
</p>

---

## English

**GelTool** is a **pure client-side, single-file, zero-dependency** web studio for processing, assembling, annotating, and quantifying electrophoresis gel images — designed for **DNA agarose gels (EtBr / GelRed / SYBR)**, **SDS-PAGE protein gels (Coomassie / Silver)**, **Western blots (ECL chemiluminescence & multi-blot stacks)**, and **multi-channel fluorescence merge & collages**.

All processing and quantification run 100% locally in your browser with zero data uploads. Download `GelTool.html` and double-click it to use completely offline in any modern browser. The interface supports one-click **English / 中文** switching, **Dark / Light** themes, 5 built-in synthetic demo gels, and optional GitHub update checks when online (silent and unaffected when offline).

### Usage

1. Download [GelTool.html](./GelTool.html).
2. Double-click `GelTool.html` to open it in Chrome, Edge, Firefox, or Safari.
3. Drag and drop gel images (8/16/32-bit TIFF, PNG, JPG, WebP, or `.geltool.json` projects), paste via `Ctrl+V`, or load one of the 5 built-in demo gels to explore.

### Key Features

1. **Multi-WB Vertical Stack Collage & Fluorescence Multi-Channel Merge**
   - **WB Stack Collage**: Stack multiple Western blot strips (e.g., target proteins + Tubulin/GAPDH loading controls) at a unified width with shared top lane alignment, lane labels, treatment matrix, and group brackets (`⊓` bracket or `—` underline style). Click any strip (in the panel or directly on canvas) to independently adjust levels, rotation, crop, and per-strip Marker rulers. Includes zero-distortion **Uniform Crop** (`Match Height`, `Sync Exact Crop`, `Lock Strip Ratio`), unified antibody title placement (`Bottom / Left / Right / Top / None`) with X/Y fine-tuning or direct canvas dragging (double-click to rename), and a top-only `kDa` unit header option.
   - **Multi-Channel Fluorescence Merge**: Import or drag-and-drop multiple fluorescence channel images at once with independent per-channel pseudocolor, visibility, Min/Max levels, gain, invert, pixel-level X/Y registration (`±40 px`), 3 blend modes (`Screen/Add`, `Max`, `Multiply`), and 4 layouts (`Merge Only`, `Horizontal`, `Vertical`, `2×2 Grid`).
2. **Non-Destructive Adjustments, Full TIFF Codec, Crop-Locked Markers & PS-Style History**
   - Pure-JS 8/16/32-bit TIFF decoder (Uncompressed, LZW, PackBits, Deflate, Predictor 2, Strips/Tiles, Planar & Palette) preserving full 16-bit camera dynamic range, plus `Ctrl+V` clipboard paste.
   - 8 gel presets, interactive log histogram & levels, brightness/contrast, gamma (with linear/nonlinear academic integrity badge), RGB channel extraction, background flattening, 0.1° fine rotation with leveling grid, and Raw-vs-Edited split comparison (single-gel mode).
   - **Crop-Locked Calibration**: Cropping or resetting crop automatically remaps Marker ticks, lane positions, measurements, ROIs, and annotations in physical gel coordinates (or only that strip's markers in WB Stack mode) so calibration never drifts.
   - **Photoshop-Style Edit History (`Ctrl+H`)**: Floating history panel recording up to 60 named steps for one-click jump back/forward, plus confirmation dialogs for **Reset All** and **Back to Home**.
3. **True Physical Print Sizing (`mm` + `7 pt`), Auto-Fit Canvas & Scrollbars**
   - Works directly in real publication coordinates (`mm` width presets for `1/4 A4 / 50 mm`, `1/3 A4 / 65 mm`, `Single-Col / 85 mm`, `Wide / 120 mm`, with `7 pt` default typography) while preserving full original camera pixel resolution — pasting into Illustrator or opening PDF yields 1:1 physical dimensions and exact `7 pt` text without rescaling.
   - Exact text-measured bounding-box auto-fit ensures rotated labels, matrices, markers, and annotations outside the gel edge are never clipped, while keeping the gel anchored on screen without viewport jumps as margins grow, paired with interactive scrollbars and optional manual margins.
4. **Unified Lane Alignment, 3-Mode Treatment Matrix (`± / Aa / ◢`) & Marker Calibration**
   - **Top-Level Lane Grid Alignment**: Align non-uniform gel lanes horizontally in **Single Lane** or **Move All** mode (drag lane labels, matrix columns, or vertical alignment guides directly on canvas, or shift/scale all lanes from the panel) — synchronized across Lane Labels, Treatment Matrix columns, and Group Brackets.
   - **3-Mode Treatment Matrix & Chinese IME Support**: Supports `±` binary symbol rows (click to cycle `−` → `+` → `blank`), `Aa` number/text spreadsheet rows (`Tab` navigation & `Ctrl+V` row paste from Excel), and `◢` concentration/time wedge triangles, plus full Chinese label support and double-click in-place canvas editing.
   - **MW / Size Marker Rulers & Marker Reference Photo Overlay**: Built-in DNA (`DL2000`, `DL5000`, `DL15000`, `100 bp`, `1 kb`) and Protein (`10–180`, `10–250`, `15–130 kDa`) ladders (left-aligned by default, with automatic top spacing to avoid colliding with matrix row titles) and full-gel horizontal alignment guides. Import a white-light/colorimetric prestained Marker photo directly onto any blot (auto-synced with rotation & crop, adjustable blend/opacity/X-Y nudge, auto-hidden on export by default or exportable for source-data verification).
5. **Bio-Rad-Style Multi-Band Densitometry & MW Estimation**
   - **Band Size Estimator**: Piecewise log-linear fit from calibrated Marker bands (with $R^2$).
   - **Single-ROI Multi-Band Peak Splitting**: Automatically detects and quantifies multiple stacked bands inside a single vertical lane ROI, with adjustable sensitivity, draggable horizontal band boundaries on canvas, manual split/delete, custom band naming, and per-band `★` reference selection (`Rel. Qty` & `Band %`).
   - **5 Background Subtraction Modes**: Local Top/Bottom strip (with visual sampling preview), Local Perimeter Ring, Manual Blank BG Box, 1D Linear Valley Baseline, and None; measures on **Raw Linear Grayscale** by default.
   - **Multi-Group & Loading Control Normalization**: Independent statistics per band group (`n`, `Σ`, `Mean ± SD`), optional `Ctrl` loading-control normalization, 3 chart modes (`1D Profile`, `Band Bars`, `Lane Bars`), Bio-Rad-style Full Data Table modal, and one-click CSV / Excel TSV copy.
6. **Publication TIFF / PNG (`150–1200 DPI`), Editable Vector PDF, Layered SVG & Copy to AI**
   - Export **PNG** & lossless **TIFF (`.tif`)** with exact **150 / 300 / 600 / 1200 DPI** metadata tags, **Editable Vector PDF** (lossless FlateDecode embedded full-res gel panels + editable Latin/CJK `pt` vector text & graphics), **Layered SVG** (`pt` physical dimensions), **JPG**, **WebP**, `.geltool.json` project files, and a copyable Methods Processing Parameters Log.
   - **Copy to AI**: Copies layered SVG directly to clipboard — press `Ctrl+V` in **Adobe Illustrator / Figma / Inkscape** to edit organized vector layers (`Gel_Images`, `WB_Panel_Titles` / `Channel_Titles`, `Lane_Labels`, `Condition_Matrix`, `Group_Brackets`, `Markers`, `Annotations`).

### Keyboard Shortcuts

| Shortcut | Action |
|---|---|
| `Ctrl+V` | Paste image from clipboard |
| `Ctrl+Z` / `Ctrl+Y` | Undo / Redo |
| `Ctrl+H` | Toggle Edit History panel |
| `Wheel` / `Space + Drag` | Zoom / Pan canvas |
| `V` / `H` / `C` | Select / Pan / Crop (`Enter` to apply) |
| `M` / `L` | Marker Ruler / Lane Alignment |
| `A` / `K` / `P` / `R` / `T` | Arrow / Triangle / Side Pointer / Box / Text |
| `D` | Densitometry ROI |
| `Delete` / `Esc` | Delete selected / Close modal or exit mode |

### Build from Source

```powershell
powershell -ExecutionPolicy Bypass -File .\build.ps1
```

### Author & Credits

- **Author**: **Chen Yulin**
- **Co-developed with**: **Antigravity** (Google DeepMind)

---

## 中文

**GelTool** 是一款面向生命科学实验人员的**纯前端、单文件、零依赖**通用胶图处理、拼图排版与定量分析工坊，适用于 **DNA 琼脂糖胶 (EtBr / GelRed / SYBR)**、**SDS-PAGE 蛋白胶 (考马斯亮蓝 / 银染)**、**Western Blot (ECL 化学发光与多条带拼板)** 以及 **多通道荧光凝胶/印迹合并与拼图**。

所有图像处理与定量计算均 100% 在本地浏览器完成，**绝不上传任何实验数据**。下载 `GelTool.html` 直接双击即可完全离线使用；支持一键切换**中文 / English**、**深色 / 浅色**主题、内置 5 组合成示例胶图，联网时支持可选的 GitHub 版本更新检查（离线时完全静默、不影响使用）。

### 使用方式

1. 下载单文件 [GelTool.html](./GelTool.html)。
2. 使用 Chrome、Edge、Firefox 或 Safari 双击即可本地离线打开。
3. 直接拖入胶图（支持 8/16/32-bit TIFF、PNG、JPG、WebP 或 `.geltool.json` 工程文件）、按 `Ctrl+V` 从剪贴板粘贴，或点击「示例胶图」体验内置示例。

### 核心功能

1. **WB 多条带垂直拼图与荧光多通道合并**
   - **WB 多条带垂直拼图**：将多张不同 WB 条带（如目标蛋白 + 内参 Tubulin/GAPDH）按统一栏宽垂直对齐堆叠，共享顶部泳道网格、泳道名、处理矩阵与分组标注（支持 `⊓` 分组括号与 `—` 下划线）。点击右侧条带卡片或直接点击画布中的某条 WB，即可独立调节该条带的色阶、旋转、裁剪与 Marker 标尺；提供无拉伸**统一裁剪尺寸**（一键统一等高 / 同步当前裁剪框 / 锁定等高裁剪）、抗体标题统一位置（下 / 左 / 右 / 上 / 隐藏）及 X/Y 统一微调（支持画布直接拖动与双击改名），以及仅在顶部条带显示 `kDa` 单位头选项。
   - **荧光多通道合并与拼图**：支持一次导入或拖入多张荧光通道图，每个通道独立调节伪彩、显隐、色阶、增益、反色及 X/Y 像素微调对齐（`±40 px`），支持 3 种融合模式（荧光相加 / 最大值 / 正片叠底）与 4 种拼图排版（仅 Merge / 水平并排 / 垂直堆叠 / 2×2 网格）。
2. **非破坏性调节、全兼容 TIFF 编解码、裁剪坐标锁定与 PS 风格历史记录**
   - 纯 JS 解码 8/16/32-bit TIFF（支持无压缩、LZW、PackBits、Deflate、水平预测、条带/瓦片、分平面与调色板）完整保留成像仪 16-bit 动态范围，同时支持 `Ctrl+V` 剪贴板直接粘贴。
   - 提供 8 种常用凝胶预设、对数直方图与色阶、亮度/对比度、Gamma（含线性/非线性学术合规标识）、RGB 通道提取、背景均一化、0.1° 微调旋转与辅助线、原图分屏对比（单胶模式）。
   - **裁剪锁定 Marker 坐标**：裁剪或恢复全图时自动按物理坐标重映射 Marker 刻度、泳道、测点、定量框与标注（WB 拼图模式下仅重映射当前条带的 Marker），校准位置绝不偏移。
   - **PS 风格悬浮编辑历史 (`Ctrl+H`)**：记录多达 60 步具名操作，点击任意节点自由回退/前进；顶栏提供带防误操作确认弹窗的 **「一键还原」** 与 **「退回首页」**。
3. **真实出版物理尺寸 (`mm` + 默认 `7 pt`)、零跳动防裁切画布与滚动条**
   - 全流程基于真实印刷坐标系（提供 `1/4 A4 (50 mm)`、`1/3 A4 (65 mm)`、`单栏 (85 mm)`、`宽胶 (120 mm)` 宽度预设与默认 `7 pt` 字号），同时完整保留原始胶图全像素分辨率——导出 PDF 或复制到 Illustrator (AI) 均为 1:1 真实物理尺寸与精准 `7 pt` 字号，无需二次缩放。
   - 依据真实字体度量自动扩展画布边界，确保旋转泳道名、处理矩阵、Marker 与胶图外标注绝不被裁切；扩展画布时胶图在屏幕中保持锚定零跳动，并配备交互式水平/垂直滚动条及手动四向留白模式。
4. **顶层统一泳道对齐、三模式处理矩阵 (`± / Aa / ◢`) 与 Marker 校准**
   - **顶层泳道网格对齐**：不依赖是否显示泳道名，统一控制泳道名、实验处理矩阵与分组括号的水平对齐；支持**单个泳道**与**总体平移/缩放**，可在画布上直接左右拖动泳道名、矩阵列或垂直对齐线精准对位。
   - **三模式实验处理矩阵与中文就地编辑**：支持 `±` 符号行（点选循环 `− → + → 空`）、`Aa` 数值/文字行（支持 `Tab` 跳格与从 Excel `Ctrl+V` 整行粘贴）与 `◢` 浓度/时间梯度三角行；全面支持中文泳道名与画布双击就地编辑。
   - **标准品 Marker 标尺与 Marker 对齐参考照叠加**：内置 DNA（`DL2000 / DL5000 / DL15000 / 100 bp / 1 kb`）与蛋白（`10–180 / 10–250 / 15–130 kDa`）模板（统一默认左侧，自动避让上方条件矩阵标题防重叠），支持贯穿全胶的水平对齐线；可将白光/彩色预染 Marker 照片直接叠加到显影照上（自动同步旋转与裁剪，支持透明度、混合模式与 X/Y 像素微调，默认导出自动隐藏，取消勾选也可导出含标尺照的核验图）。
5. **类 Bio-Rad 单框多条带灰度定量与分子量估算**
   - **分子量 / 片段大小估算**：基于已校准 Marker 进行分段对数线性拟合（附 $R^2$）。
   - **单框多条带自动分峰**：在单个纵向泳道框内自动识别并分开统计多条堆叠条带，支持分峰灵敏度调节、画布直接拖拽分带边界、手动添加/删除分带、自定义条带命名，以及对**任意单个条带设为基准 (`★`)** 计算相对定量 (`Rel. Qty`) 与同框占比 (`Band %`)。
   - **5 种减背景模式**：局部上下背景（带画布采样区可视化）、局部四周环状背景、手动空白背景框 (`BG`)、1D 峰线性基线扣除与不减背景；默认基于未调节的**原始线性灰度**计算。
   - **多组统计与内参归一化**：支持多条带分组独立统计、指定内参组 (`Ctrl`) 自动计算目标/内参归一化倍数，提供 `1D 轮廓 / 分带柱图 / 泳道柱图` 切换、类 Bio-Rad 完整数据表弹窗及一键复制 CSV / Excel (TSV)。
6. **期刊级 TIFF / PNG (`150–1200 DPI`)、矢量 PDF / 分层 SVG 与一键复制到 AI**
   - 支持导出带真实 **150 / 300 / 600 / 1200 DPI** 分辨率标签的无损 **TIFF (`.tif`)** 与 **PNG**、**可编辑矢量 PDF**（无损全分辨率嵌入胶图 + 可编辑中英文 `pt` 矢量文字与线条）、**分层 SVG**（`pt` 真实物理尺寸）、**JPG**、**WebP**、工程文件 `.geltool.json` 及可复制的处理参数日志（用于论文 Methods 记录）。
   - **复制到 AI**：点击顶栏「复制到 AI」，在 **Adobe Illustrator / Figma / Inkscape** 中按 `Ctrl+V` 即可直接粘贴含独立可编辑图层（`Gel_Images`、`WB_Panel_Titles` / `Channel_Titles`、`Lane_Labels`、`Condition_Matrix`、`Group_Brackets`、`Markers`、`Annotations`）的完整矢量图。

### 常用快捷键

| 快捷键 | 功能 |
|---|---|
| `Ctrl+V` | 从剪贴板粘贴胶图 |
| `Ctrl+Z` / `Ctrl+Y` | 撤销 / 重做 |
| `Ctrl+H` | 打开 / 关闭编辑历史面板 |
| `滚轮` / `空格 + 拖动` | 缩放 / 平移画布 |
| `V` / `H` / `C` | 选择 / 抓手平移 / 裁剪（`Enter` 应用） |
| `M` / `L` | Marker 标尺 / 泳道对齐 |
| `A` / `K` / `P` / `R` / `T` | 箭头 / 三角 / 侧边蛋白标签 / 方框 / 文字 |
| `D` | 灰度定量框 |
| `Delete` / `Esc` | 删除选中 / 关闭弹窗或退出当前模式 |

### 从源码构建

```powershell
powershell -ExecutionPolicy Bypass -File .\build.ps1
```

### 作者与致谢

- **作者**：**Chen Yulin**
- **协作开发**：**Antigravity**（Google DeepMind）
