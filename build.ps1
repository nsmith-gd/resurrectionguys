<#
.SYNOPSIS
  One-step packaged Windows build of Resurrection Guys.
.DESCRIPTION
  Fetches the pinned Godot 4.3 editor + export templates (first run only, ~1 GB),
  stamps the version and git sha into the game, exports the Windows build and zips it as
    builds\ResurrectionGuys-<version>-<gitsha>.zip
  (Development builds get a "-dev" suffix). builds\latest.txt names the newest zip.
  The zip is self-contained: unzip anywhere and run ResurrectionGuys.exe (no editor needed).
.PARAMETER Config
  Shipping (release export, default) or Development (debug export: console + error output).
.PARAMETER Release
  Also upload the zip as a GitHub release asset (needs the gh CLI, logged in).
.EXAMPLE
  .\build.ps1
  .\build.ps1 -Config Development
#>
param(
  [ValidateSet('Shipping', 'Development')][string]$Config = 'Shipping',
  [switch]$Release
)
$ErrorActionPreference = 'Stop'
$Root = $PSScriptRoot
$GodotVer = '4.3-stable'
$TplVer = '4.3.stable'
$OnWindows = $IsWindows -or ($env:OS -eq 'Windows_NT')
Set-Location $Root

function Step($m) { Write-Host "== $m" -ForegroundColor Cyan }

# --- version + git sha --------------------------------------------------------
$Version = (Get-Content (Join-Path $Root 'VERSION') -Raw).Trim()
$Sha = (git -C $Root rev-parse --short=7 HEAD).Trim()
if (-not $Sha) { throw 'Not a git checkout: the git sha is part of the build name.' }
if (git -C $Root status --porcelain --untracked-files=no) { $Sha = "$Sha-dirty" }
$Name = "ResurrectionGuys-$Version-$Sha" + $(if ($Config -eq 'Development') { '-dev' } else { '' })
Step "Building $Name ($Config)"

# --- Godot editor + export templates (pinned, downloaded once) ----------------
$BinDir = Join-Path $Root '.godot-bin'
New-Item -ItemType Directory -Force $BinDir | Out-Null
$Base = "https://github.com/godotengine/godot/releases/download/$GodotVer"
if ($env:GODOT) { $Godot = $env:GODOT }
elseif ($OnWindows) {
  $Godot = Join-Path $BinDir "Godot_v${GodotVer}_win64_console.exe"
  if (-not (Test-Path $Godot)) {
    Step 'Downloading Godot editor'
    $zip = Join-Path $BinDir 'godot.zip'
    Invoke-WebRequest "$Base/Godot_v${GodotVer}_win64.exe.zip" -OutFile $zip
    Expand-Archive $zip -DestinationPath $BinDir -Force; Remove-Item $zip
  }
} else {
  & bash (Join-Path $Root 'tools/get_godot.sh') | Out-Null
  $Godot = Join-Path $BinDir 'godot'
}
$TplDir = if ($OnWindows) { Join-Path $env:APPDATA "Godot/export_templates/$TplVer" }
          elseif ($IsMacOS) { Join-Path $HOME "Library/Application Support/Godot/export_templates/$TplVer" }
          else { Join-Path $HOME ".local/share/godot/export_templates/$TplVer" }
if (-not (Test-Path (Join-Path $TplDir 'windows_release_x86_64.exe'))) {
  Step 'Downloading export templates (~1 GB, first run only)'
  $tpz = Join-Path $BinDir 'templates.tpz'
  Invoke-WebRequest "$Base/Godot_v${GodotVer}_export_templates.tpz" -OutFile $tpz
  $tmp = Join-Path $BinDir 'tpl'
  Expand-Archive $tpz -DestinationPath $tmp -Force   # .tpz is a zip
  New-Item -ItemType Directory -Force $TplDir | Out-Null
  Move-Item (Join-Path $tmp 'templates/*') $TplDir -Force
  Remove-Item $tmp, $tpz -Recurse -Force
}

# --- stamp, import, export ----------------------------------------------------
$Info = Join-Path $Root 'build_info.json'
$Out = Join-Path $Root "builds/$Name"
try {
  @{ version = $Version; sha = $Sha; config = $Config; built = (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ') } |
    ConvertTo-Json | Set-Content $Info -Encoding utf8
  if (Test-Path $Out) { Remove-Item $Out -Recurse -Force }
  New-Item -ItemType Directory -Force $Out | Out-Null

  Step 'Importing project'
  & $Godot --headless --path $Root --import 2>&1 | Out-Null
  Step 'Exporting Windows build'
  $mode = if ($Config -eq 'Development') { '--export-debug' } else { '--export-release' }
  & $Godot --headless --path $Root $mode 'Windows' (Join-Path $Out 'ResurrectionGuys.exe') 2>&1 | Write-Host
  if (-not (Test-Path (Join-Path $Out 'ResurrectionGuys.exe'))) { throw 'Export failed: no ResurrectionGuys.exe produced.' }

  # P2P SDK runtime: Steam (dev App ID 480 "Spacewar" until we have our own).
  Set-Content (Join-Path $Out 'steam_appid.txt') '480' -NoNewline
  $steam = Join-Path $Root 'third_party/steam/win64'
  if (Test-Path $steam) { Copy-Item (Join-Path $steam '*') $Out -Recurse -Force }
  else { Write-Warning 'Steam runtime not found in third_party/steam/win64; packaging without it (direct-connect play still works).' }
  Copy-Item (Join-Path $Root 'VERSION') $Out

  Step 'Zipping'
  $ZipPath = Join-Path $Root "builds/$Name.zip"
  if (Test-Path $ZipPath) { Remove-Item $ZipPath }
  Compress-Archive -Path (Join-Path $Out '*') -DestinationPath $ZipPath
  Set-Content (Join-Path $Root 'builds/latest.txt') "$Name.zip" -NoNewline
} finally {
  if (Test-Path $Info) { Remove-Item $Info }
}

if ($Release) {
  Step 'Uploading GitHub release'
  $tag = "build-$Version-$Sha"
  gh release create $tag $ZipPath --title $Name --notes "Packaged Windows $Config build $Name." --target (git rev-parse HEAD)
}
Step "Done: builds/$Name.zip"
