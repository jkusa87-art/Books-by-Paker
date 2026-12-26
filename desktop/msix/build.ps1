param(
  [Parameter(Mandatory=$true)][ValidatePattern('^\d+\.\d+\.\d+$')][string]$Version
)
$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '..\..')
$root = (Get-Location).Path
$layout = Join-Path $root 'msix-layout'
$unpacked = Join-Path $root 'msix-unpacked'
$out = Join-Path $root "Books-$Version-Store-candidate.msix"
foreach ($path in @($layout, $unpacked, $out)) {
  if (Test-Path -LiteralPath $path) { throw "Output already exists: $path" }
}
$source = Join-Path $root 'desktop\dist\win-unpacked'
if (!(Test-Path -LiteralPath (Join-Path $source 'Books by Paker.exe'))) { throw 'Windows executable absent' }
if (!(Test-Path -LiteralPath (Join-Path $source 'resources\app.asar'))) { throw 'Electron ASAR absent' }
New-Item -ItemType Directory -Path $layout | Out-Null
Copy-Item -Path (Join-Path $source '*') -Destination $layout -Recurse
$assets = Join-Path $layout 'Assets'
New-Item -ItemType Directory -Path $assets | Out-Null

# Use the existing project's PNG, unchanged in the repository. Generate only
# size-specific Store transport assets; no new artwork or changed source icon.
Add-Type -AssemblyName System.Drawing
$icon = [System.Drawing.Image]::FromFile((Join-Path $root 'shared\icon.png'))
try {
  foreach ($entry in @(@{Name='StoreLogo.png';Size=50}, @{Name='Square150x150Logo.png';Size=150}, @{Name='Square44x44Logo.png';Size=44})) {
    $size = [int]$entry.Size
    $bitmap = [System.Drawing.Bitmap]::new($size,$size,[System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
    try {
      $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
      try {
        $graphics.Clear([System.Drawing.Color]::Transparent)
        $graphics.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
        $scale = [Math]::Min($size / $icon.Width, $size / $icon.Height)
        $w = [int][Math]::Round($icon.Width * $scale)
        $h = [int][Math]::Round($icon.Height * $scale)
        $graphics.DrawImage($icon,[System.Drawing.Rectangle]::new([int](($size-$w)/2),[int](($size-$h)/2),$w,$h))
      } finally { $graphics.Dispose() }
      $bitmap.Save((Join-Path $assets $entry.Name),[System.Drawing.Imaging.ImageFormat]::Png)
    } finally { $bitmap.Dispose() }
  }
} finally { $icon.Dispose() }

$template = Get-Content -LiteralPath 'desktop\msix\AppxManifest.xml' -Raw
if ([regex]::Matches($template,'__VERSION__').Count -ne 1) { throw 'Manifest version placeholder mismatch' }
$rendered = $template.Replace('__VERSION__',"$Version.0")
[System.IO.File]::WriteAllText((Join-Path $layout 'AppxManifest.xml'),$rendered,[System.Text.UTF8Encoding]::new($false))
$kit = Get-ChildItem 'C:\Program Files (x86)\Windows Kits\10\bin\*\x64\makeappx.exe' |
  Sort-Object { [version]$_.Directory.Parent.Name } | Select-Object -Last 1
if (!$kit) { throw 'Windows SDK MakeAppx not found' }
& $kit.FullName pack /d $layout /p $out
if ($LASTEXITCODE -ne 0) { throw 'MakeAppx pack failed' }
& $kit.FullName unpack /p $out /d $unpacked
if ($LASTEXITCODE -ne 0) { throw 'MakeAppx unpack failed' }

# Verify package contents, Store identity, application entry point and version.
[xml]$xml = Get-Content -LiteralPath (Join-Path $unpacked 'AppxManifest.xml') -Raw
$ns = [System.Xml.XmlNamespaceManager]::new($xml.NameTable)
$ns.AddNamespace('a','http://schemas.microsoft.com/appx/manifest/foundation/windows10')
$id = $xml.SelectSingleNode('/a:Package/a:Identity',$ns)
$publisher = $xml.SelectSingleNode('/a:Package/a:Properties/a:PublisherDisplayName',$ns)
$app = $xml.SelectSingleNode('/a:Package/a:Applications/a:Application',$ns)
if ($id.Name -cne 'JacekKusa.BooksbyPaker' -or
    $id.Publisher -cne 'CN=40E89852-A1EC-4C78-9613-D5CF88CF9602' -or
    $id.Version -cne "$Version.0" -or $id.ProcessorArchitecture -cne 'x64' -or
    $publisher.InnerText -cne 'PakerSoft.com' -or
    $app.Executable -cne 'Books by Paker.exe' -or $app.EntryPoint -cne 'Windows.FullTrustApplication') {
  throw 'Packaged Store identity or entry point mismatch'
}
foreach ($relative in @('Books by Paker.exe','resources\app.asar')) {
  $original = (Get-FileHash -LiteralPath (Join-Path $source $relative) -Algorithm SHA256).Hash
  $actual = (Get-FileHash -LiteralPath (Join-Path $unpacked $relative) -Algorithm SHA256).Hash
  if ($original -cne $actual) { throw "Packaged content differs: $relative" }
}
foreach ($relative in @('StoreLogo.png','Square150x150Logo.png','Square44x44Logo.png')) {
  if (!(Test-Path -LiteralPath (Join-Path $unpacked "Assets\$relative"))) { throw "Missing Store asset: $relative" }
}
$hash = (Get-FileHash -LiteralPath $out -Algorithm SHA256).Hash.ToLowerInvariant()
"$hash  $(Split-Path $out -Leaf)" | Set-Content -Encoding ascii -LiteralPath (Join-Path $root 'Books-Store-SHA256SUMS.txt')
Write-Host 'Store candidate validated by MakeAppx pack/unpack, manifest and content hash comparison.'
Write-Host 'Unsigned Store submission candidate; NOT an installation or Store certification test. Do not distribute as a direct installer.'
