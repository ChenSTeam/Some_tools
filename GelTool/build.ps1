# GelTool Single-File Bundler (PowerShell) — Merges src/ into standalone GelTool.html
# GelTool 单文件打包脚本 — 将 src/ 下的样式、模板与脚本合并为可独立运行的 GelTool.html
$ErrorActionPreference = 'Stop'

$root = $PSScriptRoot
$src = Join-Path $root 'src'

$template = [System.IO.File]::ReadAllText((Join-Path $src 'template.html'), [System.Text.Encoding]::UTF8)
$css = [System.IO.File]::ReadAllText((Join-Path $src 'styles.css'), [System.Text.Encoding]::UTF8)

$jsFiles = @(
  'i18n.js',
  'tiff.js',
  'demoGels.js',
  'imagePipeline.js',
  'state.js',
  'analysis.js',
  'renderer.js',
  'pdfExporter.js',
  'exporter.js',
  'updater.js',
  'app.js'
)

$jsParts = @()
foreach ($f in $jsFiles) {
  $p = Join-Path $src $f
  $content = [System.IO.File]::ReadAllText($p, [System.Text.Encoding]::UTF8)
  $jsParts += "// ===== $f =====`n$content"
}
$allJs = ($jsParts -join "`n`n")

$outHtml = $template.Replace('/*__INLINE_CSS__*/', $css).Replace('/*__INLINE_JS__*/', $allJs)

$outPath = Join-Path $root 'GelTool.html'
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
[System.IO.File]::WriteAllText($outPath, $outHtml, $utf8NoBom)

$sizeKb = [Math]::Round((Get-Item $outPath).Length / 1024, 1)
Write-Host "Built standalone $outPath ($sizeKb KB)"
