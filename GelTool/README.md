# GelTool (`v1.0.0`)

<p align="center">
  <a href="#english">English</a> | <a href="#中文">中文</a>
</p>

---

## English

**GelTool** is a **pure client-side, single-file, zero-dependency** web studio for processing and annotating electrophoresis gel images — designed for **DNA agarose gels (EtBr / GelRed / SYBR)**, **SDS-PAGE protein gels (Coomassie / Silver)**, **Western blots (ECL chemiluminescence)**, and **multi-channel fluorescence merge & collages**.

Everything runs 100% locally inside your browser with zero data upload. Double-click `GelTool.html` offline or host it on GitHub Pages. The UI supports clean one-click **English / 中文** switching and **Dark / Light** themes.

### Key Features

1. **Multi-Channel Fluorescence Merge & Collage**
   - Import multiple fluorescence channels at once (including 8/16-bit TIFF; drag-and-drop multiple files directly to enter multi-channel mode).
   - Independent per-channel pseudocolor, visibility, Min/Max levels, gain, invert, and pixel-level X/Y shift alignment (`±40 px`).
   - 3 blend modes (`Screen/Add`, `Max`, `Multiply`) and 4 publication layouts (`Merge Only`, `Horizontal Split`, `Vertical Stack`, `2×2 Grid`).
2. **Auto-Fit Unclipped Canvas & Manual Sizing**
   - Exact text-measured bounding-box auto-fit guarantees rotated lane labels, treatment matrices, markers, and free annotations outside the gel edge are never clipped.
   - Switch to manual margins (`Top / Bottom / Left / Right`) anytime with `+30px / -20px` and one-click **Auto-Fit Unclipped**.
3. **Scientific Non-Destructive Adjustments & Native 16-bit TIFF**
   - Pure-JS 8/16/32-bit TIFF decoder (Uncompressed / PackBits / Deflate / Predictor) preserving full 16-bit camera dynamic range, plus PNG / JPG / WebP and `Ctrl+V` clipboard paste.
   - One-click gel presets, interactive log-scale histogram & levels, brightness/contrast, gamma (with linear/nonlinear academic integrity indicator), RGB channel extraction (Red channel for Coomassie), background flattening, 0.1° fine rotation with leveling grid, non-destructive crop, and split Raw-vs-Edited comparison.
4. **Interactive Treatment Matrix (`− / + / Blank`), Lanes & Marker Rulers**
   - **Treatment Matrix**: Put treatment names on the left and click cells to cycle **`−` → `+` → `blank`** (right-click for custom text such as `++` or `10 μM`), or click cells directly on the canvas! Includes quick templates (`2×2 (−/+)`, `Dose`, `Clear Lane 1 (M)`), row reordering, optional divider rules, and independent toggling/positioning of lane names (`Above Gel`, `Above Matrix`, `Below Gel`, or hidden for clean minimalist figures).
   - **MW / Size Marker Rulers**: Built-in `DL2000`, `DL5000`, `DL15000`, `100 bp`, `1 kb`, `Protein 10–180 / 10–250 / 15–130 kDa`. Drag ticks vertically on canvas with a full-gel horizontal green alignment guide.
   - **Analysis**: Piecewise log-linear band size estimator (`bp / kDa`, with $R^2$) and local-background-subtracted band densitometry with equal-box cloning and CSV export.
5. **Multi-Format Export & One-Click Copy to Adobe Illustrator (AI)**
   - Export **PNG** (`1×–4×`), **Editable Vector PDF** (lossless FlateDecode embedded gel panels + editable Latin/CJK vector text + vector ticks/arrows), **Layered SVG**, **JPG**, **WebP**, and editable project files (`.geltool.json`).
   - **Copy to AI**: Copies Illustrator-optimized layered SVG directly to clipboard — press `Ctrl+V` in **Adobe Illustrator / Figma / Inkscape** to edit separate layers (`Gel_Images`, `Lane_Labels`, `Condition_Matrix`, `Group_Brackets`, `Markers`, `Annotations`).

### Shortcuts

| Shortcut | Action |
|---|---|
| `Ctrl+V` | Paste image from clipboard |
| `Ctrl+Z` / `Ctrl+Y` | Undo / Redo |
| `Wheel` / `Space + Drag` | Zoom / Pan canvas |
| `V` / `H` / `C` | Select / Pan / Crop |
| `M` / `L` | Marker Ruler / Lane Alignment |
| `A` / `K` / `P` / `R` / `T` | Arrow / Triangle / Side Pointer / Box / Text |
| `D` | Densitometry ROI |
| `Delete` / `Esc` | Delete selected / Exit current mode |

### Rebuild from Source

```powershell
powershell -ExecutionPolicy Bypass -File .\build.ps1
```

### Changelog
- **`v1.0.0`**: Initial release with non-destructive 16-bit TIFF gel processing, multi-channel fluorescence collage, auto-fit/manual canvas sizing, interactive `− / + / blank` treatment matrix, MW/bp estimator, densitometry, editable vector PDF/SVG export, Copy-to-AI, and bilingual EN/ZH UI.

### Credits & Contributions
- **Requirements & Lab Workflow Design**: Repository Author
- **Architecture, Implementation (16-bit TIFF decoder, multi-channel engine, vector PDF/SVG exporter, UI) & Documentation**: Co-developed with **Antigravity** (Google DeepMind)

---

## 中文

**GelTool** 是一款面向生命科学实验人员的**纯前端、单文件、零依赖**通用胶图处理与学术发表排版工坊，适用于 **DNA 琼脂糖胶 (EtBr / GelRed / SYBR)**、**SDS-PAGE 蛋白胶 (考马斯亮蓝 / 银染)**、**Western Blot (ECL 化学发光)** 以及 **多通道荧光凝胶/印迹合并与拼图**。

所有计算 100% 在本地浏览器内存完成，**绝不上传任何实验图像**。可直接双击 `GelTool.html` 离线使用，或托管在 GitHub Pages 在线分享；界面支持一键切换纯**中文 / English** 与**深色 / 浅色**主题。

### 核心功能

1. **荧光多通道合并与学术拼图**
   - 支持一次导入或拖入多张通道图（支持 8/16-bit TIFF），每个通道独立调节伪彩颜色、显隐、Min/Max 色阶、增益、反色及 X/Y 像素微调对齐（`±40 px`）。
   - 支持 3 种融合模式（荧光相加 / 最大值 / 正片叠底）与 4 种拼图排版（仅 Merge / 水平并排 / 垂直堆叠 / 2×2 网格）。
2. **自动防裁切画布与手动尺寸控制**
   - 通过真实字体度量计算旋转泳道名、处理矩阵、Marker 与胶图外自由标注的完整包围盒，自动扩展画布确保**任何标记绝不被裁切**；亦可随时切换手动四向留白控制或一键防裁切。
3. **科学级非破坏性调节与原生 16-bit TIFF 支持**
   - 纯 JS 解码 8/16/32-bit TIFF（Uncompressed / PackBits / Deflate / Predictor），完整保留 Bio-Rad / Tanon / ImageQuant 成像仪 16-bit 动态范围，同时支持 PNG / JPG / WebP 与 `Ctrl+V` 直接粘贴。
   - 提供一键凝胶预设、交互式对数直方图与色阶、亮度/对比度、Gamma（含学术线性/非线性合规提示）、RGB 通道提取（红通道增强考马斯蓝）、背景均一化、0.1° 微调旋转与辅助线、非破坏性裁剪、原图分屏对比。
4. **交互式实验处理矩阵 (`− / + / 空`)、泳道与 Marker 标尺**
   - **实验处理矩阵**：左侧写处理名称，右侧每条泳道以 **`−` / `+` / 空** 表示，画面极简清晰。左键点击格子（或**直接点击画布对应位置**）即可循环切换 `− → + → 空`，右键输入自定义数值（如 `++` / `10 μM`）；内置 `2×2 组合`、`梯度模板`、`清空第1道(M)` 快捷按钮、分隔线与标题对齐选项，且泳道名可独立隐藏或置于胶图上方/矩阵上方/胶图下方。
   - **Marker 标尺**：内置 `DL2000`、`DL5000`、`DL15000`、`100 bp`、`1 kb`、`Protein 10–180 / 10–250 / 15–130 kDa`，画布直接拖动刻度线并附带贯穿全胶的绿色对齐线。
   - **轻量定量分析**：基于已校准 Marker 进行分段对数线性分子量/片段大小估算（附 $R^2$），以及局部背景扣除的条带灰度定量（支持等宽复制到下一泳道与 CSV 导出）。
5. **多格式导出与一键复制到 Adobe Illustrator (AI) 分层编辑**
   - 支持保存 **PNG (1×–4×)**、**可编辑矢量 PDF**（无损 FlateDecode 嵌入胶图 + 可编辑中英文矢量文字与线条）、**分层 SVG**、**JPG**、**WebP** 与完整工程文件 **`.geltool.json`**。
   - **复制到 AI**：点击顶栏「复制到 AI」，直接到 **Adobe Illustrator / Figma / Inkscape** 按 **`Ctrl+V`** 即可粘贴包含 `Gel_Images`、`Lane_Labels`、`Condition_Matrix`、`Group_Brackets`、`Markers`、`Annotations` 等独立可编辑图层的完整矢量图。

### 目录结构与重新打包

```text
GelTool/
├── GelTool.html        # 单文件独立网页版（直接双击打开，或托管至 GitHub Pages）
├── README.md           # 中英双语说明文档
├── build.ps1           # 打包脚本（合并 src/ 为单文件 GelTool.html）
└── src/                # 模块化源码
```

修改 `src/` 源码后，在 `GelTool/` 目录运行：
```powershell
powershell -ExecutionPolicy Bypass -File .\build.ps1
```

### 版本记录
- **`v1.0.0`**：首个完整版本，涵盖 16-bit TIFF 解码、非破坏性胶图调节、荧光多通道合并与拼图、自动防裁切/手动画布控制、交互式 `− / + / 空` 实验处理矩阵、Marker 标尺与分子量估算、灰度定量、可编辑矢量 PDF/SVG 导出、一键复制到 AI 分层编辑及中英双语界面切换。

### 贡献与致谢
- **需求提出、实验场景设计与功能规划**：仓库作者
- **系统架构、核心代码实现（16-bit TIFF 解码、多通道拼图、纯 JS 矢量 PDF/SVG 导出、交互界面）与文档撰写**：由 **Antigravity**（Google DeepMind）协作完成
