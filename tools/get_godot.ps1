<#
  Fetches the pinned Godot 4.3 editor (console build) into .godot-bin\ and its export templates
  (Windows + Web) into %APPDATA%\Godot\export_templates\4.3.stable. Downloads only what's missing
  (~50 MB editor, ~1 GB templates on the first run). Used by godot.cmd. Works in Windows PowerShell 5.1.
#>
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'   # PS 5.1's progress bar makes a 1 GB download crawl
try { [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12 } catch {}
$Root = Split-Path $PSScriptRoot -Parent
$GodotVer = '4.3-stable'; $TplVer = '4.3.stable'
$Base = "https://github.com/godotengine/godot/releases/download/$GodotVer"
$BinDir = Join-Path $Root '.godot-bin'
New-Item -ItemType Directory -Force $BinDir | Out-Null
function Unzip($archive, $dest) {
  # Expand-Archive in PS 5.1 only accepts *.zip; the templates come as .tpz.
  $zip = $archive
  if ([IO.Path]::GetExtension($archive) -ne '.zip') { $zip = "$archive.zip"; Move-Item $archive $zip -Force }
  Expand-Archive -Path $zip -DestinationPath $dest -Force
  Remove-Item $zip -Force
}
function Fetch($url, $out) {
  for ($i = 1; $i -le 3; $i++) {
    try { Invoke-WebRequest $url -OutFile $out -UseBasicParsing; return }
    catch { if ($i -eq 3) { throw }; Write-Host "  download failed ($($_.Exception.Message)), retrying..."; Start-Sleep -Seconds (5 * $i) }
  }
}
try {
  $Godot = Join-Path $BinDir "Godot_v${GodotVer}_win64_console.exe"
  if (-not (Test-Path $Godot)) {
    Write-Host "[godot.cmd] Downloading Godot $GodotVer (~50 MB, first run only)..."
    $zip = Join-Path $BinDir 'godot.zip'
    Fetch "$Base/Godot_v${GodotVer}_win64.exe.zip" $zip
    Unzip $zip $BinDir
  }
  $TplDir = Join-Path $env:APPDATA "Godot\export_templates\$TplVer"
  if (-not ((Test-Path (Join-Path $TplDir 'windows_release_x86_64.exe')) -and (Test-Path (Join-Path $TplDir 'web_nothreads_release.zip')))) {
    Write-Host "[godot.cmd] Downloading Godot export templates (~1 GB, first run only)..."
    $tpz = Join-Path $BinDir 'templates.tpz'
    Fetch "$Base/Godot_v${GodotVer}_export_templates.tpz" $tpz
    $tmp = Join-Path $BinDir 'tpl'
    if (Test-Path $tmp) { Remove-Item $tmp -Recurse -Force }
    Unzip $tpz $tmp
    New-Item -ItemType Directory -Force $TplDir | Out-Null
    Get-ChildItem (Join-Path $tmp 'templates') | Move-Item -Destination $TplDir -Force
    Remove-Item $tmp -Recurse -Force
  }
  # Godot 4.3's first --import of a fresh checkout hangs (never exits) when it has to discover a
  # GDExtension (GodotSteam) itself; build.ps1 avoids that by listing the extensions up front. Same here.
  $Root = Split-Path $PSScriptRoot -Parent
  $extList = Join-Path $Root '.godot\extension_list.cfg'
  if (-not (Test-Path $extList)) {
    New-Item -ItemType Directory -Force (Join-Path $Root '.godot') | Out-Null
    $exts = Get-ChildItem (Join-Path $Root 'addons') -Recurse -Filter '*.gdextension' -ErrorAction SilentlyContinue |
      ForEach-Object { 'res://' + $_.FullName.Substring($Root.Length + 1).Replace('\', '/') }
    [IO.File]::WriteAllLines($extList, [string[]]$exts)
  }
} catch {
  Write-Host "[godot.cmd] Could not fetch Godot $GodotVer or its export templates: $($_.Exception.Message)"
  exit 1
}
exit 0
