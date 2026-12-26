# Some_tools

<p align="center">
  <a href="#english">English</a> | <a href="#中文">中文</a>
</p>

---

## English

A collection of lightweight, **pure client-side, single-file, zero-dependency** web tools for scientific research and everyday workflows. Every tool is packaged as a clearly named standalone HTML file (e.g., `GelTool.html`) that runs 100% locally in your browser — just double-click offline or host via GitHub Pages. No backend required, and your data never leaves your device.

### Tools

| Tool | Version | Description | Links |
| :--- | :---: | :--- | :--- |
| **GelTool** | `v1.0.0` | Universal gel electrophoresis & multi-channel fluorescence image studio for DNA agarose gels, SDS-PAGE, and Western blots. Supports native 16-bit TIFF, fluorescence merge/collage, interactive `− / + / blank` treatment matrices, Marker rulers, MW/bp estimation, band densitometry, editable vector PDF/SVG export, and one-click Copy-to-Illustrator (AI). | [Docs](./GelTool/README.md) · [GelTool.html](./GelTool/GelTool.html) |

> More standalone tools will be added over time, each in its own dedicated subfolder with a matching `<ToolName>.html` filename.

### Repository Layout

```text
Some_tools/
├── README.md                 # Repository overview & tool directory (this file)
├── versions.json             # Static update manifest read by all tools for silent update checks
├── GelTool/                  # Universal gel & multi-channel fluorescence tool
│   ├── GelTool.html          # Standalone single-file web app (double-click ready)
│   ├── README.md             # Detailed bilingual documentation & changelog
│   ├── build.ps1             # Bundler script (merges src/ -> GelTool.html)
│   └── src/                  # Modular source files
└── <NextTool>/               # Future standalone tools following the same convention
    ├── <NextTool>.html
    ├── README.md
    └── ...
```

### Quick Start & GitHub Pages Hosting

1. **Offline Local Use**: Download any tool's `<ToolName>.html` (e.g., `GelTool/GelTool.html`) and double-click to open it directly in Chrome / Edge / Firefox / Safari.
2. **Host Online via GitHub Pages**:
   - Push this repository to GitHub.
   - Go to **Settings → Pages** → **Deploy from a branch** → select `main` and `/ (root)`.
   - Access and share each tool directly via its URL, e.g.:
     `https://chensteam.github.io/Some_tools/GelTool/GelTool.html`

### Credits & Contributions

- **Requirements, Scientific Workflow Design & Direction**: Repository Author
- **Architecture, Core Implementation & Documentation**: Co-developed with **Antigravity** (Google DeepMind)

---

## 中文

个人与科研/日常实用轻量化网页工具合集。每个工具均遵循**纯前端、单文件独立 HTML、零外部依赖**的设计原则，并以对应工具名命名 HTML 文件（如 `GelTool.html`，避免下载多个工具后出现一堆重名 `index.html`）——既可以直接在本地双击离线使用，也可以通过 GitHub Pages 在线打开与分享；所有数据 100% 在本地浏览器内处理，绝不上传服务器。

### 工具列表

| 工具 | 版本 | 简介 | 入口 |
| :--- | :---: | :--- | :--- |
| **GelTool** | `v1.0.0` | 通用胶图与多通道荧光处理工坊：支持 DNA 胶、SDS-PAGE、Western Blot、原生 16-bit TIFF 解码、荧光多通道合并与拼图、交互式 `− / + / 空` 实验处理矩阵、Marker 标尺、分子量估算、条带灰度定量，以及导出可编辑矢量 PDF / 分层 SVG 和一键复制到 Adobe Illustrator (AI) 分层编辑。 | [详细文档](./GelTool/README.md) · [GelTool.html](./GelTool/GelTool.html) |

> 后续新开发的工具将按独立子目录陆续加入此仓库，均采用 `<工具名>.html` 命名规范。

### 仓库结构规范

```text
Some_tools/
├── README.md                 # 总体说明与工具目录（本文件）
├── versions.json             # 静态版本清单（供各工具本地静默检查更新）
├── GelTool/                  # 通用胶图与多通道荧光处理工具
│   ├── GelTool.html          # 单文件独立网页版（可直接双击打开）
│   ├── README.md             # 中英双语详细文档与版本记录
│   ├── build.ps1             # 源码打包脚本（将 src/ 合并为单文件 GelTool.html）
│   └── src/                  # 模块化源码
└── <NextTool>/               # 未来扩展的新工具（同样保持独立子目录结构）
    ├── <NextTool>.html
    ├── README.md
    └── ...
```

### 快速使用与 GitHub Pages 部署

1. **本地离线使用**：下载对应工具目录中的 `<工具名>.html`（如 `GelTool/GelTool.html`），用 Chrome / Edge / Firefox / Safari 双击打开即可离线使用。
2. **开启 GitHub Pages 在线访问与分享**：
   - 将本仓库推送至 GitHub。
   - 在仓库 **Settings → Pages** 中选择 `Deploy from a branch`，分支选 `main`、目录选 `/ (root)` 并保存。
   - 部署后即可通过对应链接直接访问并分享给他人，例如：
     `https://chensteam.github.io/Some_tools/GelTool/GelTool.html`

### 贡献与致谢

- **需求规划、实验场景设计与方向把控**：仓库作者
- **架构设计、核心代码实现与双语文档编写**：由 **Antigravity**（Google DeepMind）协作完成
