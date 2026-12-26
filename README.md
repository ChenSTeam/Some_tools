# Some_tools

<p align="center">
  <a href="#english">English</a> | <a href="#中文">中文</a>
</p>

---

## English

A collection of lightweight, **pure client-side, single-file, zero-dependency** web tools for scientific research and everyday workflows. Every tool runs 100% locally in your browser (just double-click `index.html` offline or open via GitHub Pages) — no backend required, and your data never leaves your device.

### Tools

| Tool | Version | Description | Links |
| :--- | :---: | :--- | :--- |
| **GelTool** | `v1.0.0` | Universal gel electrophoresis & multi-channel fluorescence image studio for DNA agarose gels, SDS-PAGE, and Western blots. Supports native 16-bit TIFF, fluorescence merge/collage, interactive `− / + / blank` treatment matrices, Marker rulers, MW/bp estimation, band densitometry, editable vector PDF/SVG export, and one-click Copy-to-Illustrator (AI). | [Docs](./GelTool/README.md) · [Open HTML](./GelTool/index.html) |

> More standalone tools will be added over time, each in its own dedicated subfolder.

### Repository Layout

```text
Some_tools/
├── README.md                 # Repository overview & tool directory (this file)
├── GelTool/                  # Universal gel & multi-channel fluorescence tool
│   ├── index.html            # Standalone single-file web app (double-click ready)
│   ├── README.md             # Detailed bilingual documentation & changelog
│   ├── build.ps1             # Bundler script (merges src/ -> index.html)
│   └── src/                  # Modular source files
└── <NextTool>/               # Future standalone tools following the same convention
    ├── index.html
    ├── README.md
    └── ...
```

### Quick Start & GitHub Pages Hosting

1. **Offline Local Use**: Download any tool's `index.html` and double-click to open it directly in Chrome / Edge / Firefox / Safari.
2. **Host Online via GitHub Pages**:
   - Push this repository to GitHub.
   - Go to **Settings → Pages** → **Deploy from a branch** → select `main` and `/ (root)`.
   - Access and share each tool directly via its subfolder URL, e.g.:
     `https://<username>.github.io/Some_tools/GelTool/`

---

## 中文

个人与科研/日常实用轻量化网页工具合集。每个工具均遵循**纯前端、单文件独立 HTML、零外部依赖**的设计原则——既可以直接在本地双击 `index.html` 离线使用，也可以通过 GitHub Pages 直接在线打开和分享；所有数据 100% 在本地浏览器内处理，绝不上传服务器。

### 工具列表

| 工具 | 版本 | 简介 | 入口 |
| :--- | :---: | :--- | :--- |
| **GelTool** | `v1.0.0` | 通用胶图与多通道荧光处理工坊：支持 DNA 胶、SDS-PAGE、Western Blot、原生 16-bit TIFF 解码、荧光多通道合并与拼图、交互式 `− / + / 空` 实验处理矩阵、Marker 标尺、分子量估算、条带灰度定量，以及导出可编辑矢量 PDF / 分层 SVG 和一键复制到 Adobe Illustrator (AI) 分层编辑。 | [详细文档](./GelTool/README.md) · [单文件入口](./GelTool/index.html) |

> 后续新开发的工具将按独立子目录陆续加入此仓库。

### 仓库结构规范

```text
Some_tools/
├── README.md                 # 总体说明与工具目录（本文件）
├── GelTool/                  # 通用胶图与多通道荧光处理工具
│   ├── index.html            # 单文件独立网页版（可直接双击打开）
│   ├── README.md             # 中英双语详细文档与版本记录
│   ├── build.ps1             # 源码打包脚本（将 src/ 合并为单文件 index.html）
│   └── src/                  # 模块化源码
└── <NextTool>/               # 未来扩展的新工具（同样保持独立子目录结构）
    ├── index.html
    ├── README.md
    └── ...
```

### 快速使用与 GitHub Pages 部署

1. **本地离线使用**：下载对应工具目录中的 `index.html`，用 Chrome / Edge / Firefox / Safari 双击打开即可离线使用。
2. **开启 GitHub Pages 在线访问与分享**：
   - 将本仓库推送至 GitHub。
   - 在仓库 **Settings → Pages** 中选择 `Deploy from a branch`，分支选 `main`、目录选 `/ (root)` 并保存。
   - 部署后即可通过对应子路径直接访问并分享给他人，例如：
     `https://<你的用户名>.github.io/Some_tools/GelTool/`
