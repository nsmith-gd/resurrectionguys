<#
.SYNOPSIS
  One-step packaged Windows build of Resurrection Guys.
.DESCRIPTION
  Fetches the pinned Godot 4.3 editor + export templates (first run only, ~1 GB),
  stamps the version and git sha into the game, exports the Windows build and zips it as
    builds\ResurrectionGuys-<version>-<gitsha>.zip
  (Development builds get a "-dev" suffix). builds\latest.txt names the newest zip and
  builds\build.log holds the full engine output of the last run.
  The zip is self-contained: unzip anywhere and run ResurrectionGuys.exe (no editor needed).

  Works in Windows PowerShell 5.1 (stock Windows) and PowerShell 7+ (Windows/Linux/macOS).
  On Windows, build.cmd runs this script without needing to change the execution policy.
.PARAMETER Config
  Shipping (release export, default) or Development (debug export: console + error output).
  Web: only copy the browser game (index.html + web/) into builds\ and stop: no Godot, a few seconds.
  tools/smoke.cjs uses it.
.PARAMETER Release
  Also upload the zip as a GitHub release asset (needs the gh CLI, logged in).
.EXAMPLE
  .\build.cmd
  .\build.ps1 -Config Development
#>
param(
  [ValidateSet('Shipping', 'Development', 'Web')][string]$Config = 'Shipping',
  [switch]$Release
)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'   # PS 5.1's progress bar makes a 1 GB download crawl
try { [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12 } catch {}
$Root = $PSScriptRoot
$GodotVer = '4.3-stable'
$TplVer = '4.3.stable'
$OnWindows = ($env:OS -eq 'Windows_NT')    # $IsWindows doesn't exist in PS 5.1
$OnMac = (-not $OnWindows) -and ((uname) -eq 'Darwin')
Set-Location $Root
$Builds = Join-Path $Root 'builds'
New-Item -ItemType Directory -Force $Builds | Out-Null
$Log = Join-Path $Builds 'build.log'
Set-Content $Log "Resurrection Guys build log $((Get-Date).ToString('u'))"

function Step($m) { Write-Host "== $m" -ForegroundColor Cyan; Add-Content $Log "== $m" }
function Fail($m) {
  Write-Host ''
  Write-Host "BUILD FAILED: $m" -ForegroundColor Red
  Write-Host "--- last lines of $Log ---" -ForegroundColor Red
  Get-Content $Log -Tail 40 | ForEach-Object { Write-Host $_ }
  exit 1
}

# Run a native program with its stdout+stderr going to the log file, never to PowerShell's
# error stream. (PS 5.1 + $ErrorActionPreference='Stop' turns any stderr line, e.g. Godot's
# harmless headless renderer warnings, into a terminating error: that broke the first build.ps1.)
function Run($exe, [string[]]$argv) {
  $out = [IO.Path]::GetTempFileName(); $err = [IO.Path]::GetTempFileName()
  $quoted = $argv | ForEach-Object { if ($_ -match '[\s"]') { '"' + ($_ -replace '"', '\"') + '"' } else { $_ } }
  Add-Content $Log "> $exe $($quoted -join ' ')"
  $p = Start-Process -FilePath $exe -ArgumentList $quoted -NoNewWindow -Wait -PassThru `
       -RedirectStandardOutput $out -RedirectStandardError $err
  Get-Content $out, $err | Where-Object { $_ -notmatch 'mesh_storage\.h|Parameter "m" is null|savepack: ' } | Add-Content $Log
  Remove-Item $out, $err -ErrorAction SilentlyContinue
  return $p.ExitCode
}

# (Not named "Git": PowerShell names are case-insensitive, so that would shadow git itself.)
# Never fatal: git may be missing, the folder may be a plain copy rather than a checkout, or git may
# refuse a folder owned by another Windows user ("dubious ownership"; safe.directory=* allows it).
function Invoke-GitQuiet([string[]]$argv) {
  $cmd = Get-Command git -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
  if (-not $cmd) { return $null }
  $prev = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
  try { $r = & $cmd.Source -c safe.directory=* -C $Root @argv 2>$null; if ($LASTEXITCODE -ne 0) { $r = $null } }
  catch { $r = $null } finally { $ErrorActionPreference = $prev }
  return $r
}

# --- version + git sha --------------------------------------------------------
$Version = (Get-Content (Join-Path $Root 'VERSION') -Raw).Trim()
$Sha = "$(Invoke-GitQuiet @('rev-parse', '--short=7', 'HEAD'))".Trim()
if ($Sha) {
  if (Invoke-GitQuiet @('status', '--porcelain', '--untracked-files=no')) { $Sha = "$Sha-dirty" }
} else {
  # Not fatal: the sha only labels the build. RG_BUILD_SHA lets a build server pass the commit it checked out.
  $Sha = if ($env:RG_BUILD_SHA) { $env:RG_BUILD_SHA.Substring(0, [Math]::Min(7, $env:RG_BUILD_SHA.Length)) } else { 'nogit' }
  Write-Host "Note: no git checkout or git not on PATH; labelling this build '$Sha'." -ForegroundColor Yellow
}
$Name = "ResurrectionGuys-$Version-$Sha" + $(if ($Config -eq 'Development') { '-dev' } else { '' })
Step "Building $Name ($Config)"

# --- the browser game (Ballast's Play build): index.html + web/ into builds\ ----------
# Ballast's Play button opens builds\index.html. Copied first and with no engine needed, so it
# is there even if the Godot part below fails. Every path inside stays relative.
Step 'Copying the browser game (index.html) into builds'
try {
  $WebOut = Join-Path $Builds 'web'
  foreach ($d in 'web', 'assets', 'gyms') { $p = Join-Path $Builds $d; if (Test-Path $p) { Remove-Item $p -Recurse -Force } }
  Copy-Item (Join-Path $Root 'index.html') $Builds -Force
  Copy-Item (Join-Path $Root 'swatches.html') $Builds -Force   # the palette swatch sheet (#90), next to the game
  Copy-Item (Join-Path $Root 'web') $WebOut -Recurse -Force
  Copy-Item (Join-Path $Root 'gyms') (Join-Path $Builds 'gyms') -Recurse -Force
  # Keep Godot's import step out of builds\ (it would add .import files beside the copied sounds).
  [IO.File]::WriteAllText((Join-Path $Builds '.gdignore'), '')
  # The sounds: only the .ogg files under assets\audio (not Godot's .import sidecars), same folders.
  $AudioSrc = Join-Path $Root 'assets\audio'
  foreach ($ogg in Get-ChildItem $AudioSrc -Recurse -File -Filter '*.ogg') {
    $dest = Join-Path (Join-Path $Builds 'assets\audio') $ogg.FullName.Substring($AudioSrc.Length).TrimStart('\', '/')
    New-Item -ItemType Directory -Force (Split-Path $dest) | Out-Null
    Copy-Item $ogg.FullName $dest -Force
  }
  $built = (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ')
  [IO.File]::WriteAllText((Join-Path $Builds 'build-info.js'),
    "window.RG_BUILD = { version: '$Version', sha: '$Sha', built: '$built' };`n", (New-Object Text.UTF8Encoding $false))
  foreach ($f in 'index.html', 'build-info.js', 'web\plot.js', 'web\vendor\three.module.min.js', 'web\vendor\rapier.es.js', 'gyms\audio.html', 'gyms\lookdev.html') {
    if (-not (Test-Path (Join-Path $Builds $f))) { Fail "browser game file missing from builds: $f" }
  }
  # Every sound the game loads (web\game\nightMix.js FILES, web\audio.js FILES and HORSE) must be in the build, by name.
  $audioJs = Get-Content (Join-Path $Root 'web\audio.js') -Raw
  $nightJs = Get-Content (Join-Path $Root 'web\game\nightMix.js') -Raw
  $sounds = @([regex]::Matches($audioJs + $nightJs, 'tier\d+/[A-Za-z0-9_]+\.ogg') | ForEach-Object { $_.Value })
  $horseDir = [regex]::Match($audioJs, 'assets/audio/(tier\d+)/\$\{n\}').Groups[1].Value
  $horseList = [regex]::Match($audioJs, '(?s)const HORSE = \[(.*?)\]').Groups[1].Value
  $sounds += @([regex]::Matches($horseList, "'([A-Za-z0-9_]+)'") | ForEach-Object { "$horseDir/$($_.Groups[1].Value).ogg" })
  $sounds = @($sounds | Sort-Object -Unique)
  if (-not $horseDir -or $sounds.Count -lt 20) { Fail 'could not read the sound lists in web\game\nightMix.js and web\audio.js' }
  foreach ($f in $sounds) {
    if (-not (Test-Path (Join-Path $Builds "assets\audio\$f"))) { Fail "sound missing from builds: assets/audio/$f (listed in web\game\nightMix.js or web\audio.js)" }
  }
  # The churchyard's reverb (#123, web\game\space.js) and the gym's Old pass files (assets\audio\cycle4\).
  foreach ($f in @('space\churchyard_ir.ogg', 'cycle4\tier4\bell_toll.ogg')) {
    if (-not (Test-Path (Join-Path $Builds "assets\audio\$f"))) { Fail "sound missing from builds: assets/audio/$f (#123: the reverb / the audio gym's Old pass)" }
  }
} catch { Fail "Could not copy the browser game into builds: $($_.Exception.Message)" }
if ($Config -eq 'Web') { Write-Host 'BUILD OK: builds/index.html (browser game only)' -ForegroundColor Green; exit 0 }

# --- Godot editor + export templates (pinned, downloaded once) ----------------
$BinDir = Join-Path $Root '.godot-bin'
New-Item -ItemType Directory -Force $BinDir | Out-Null
$Base = "https://github.com/godotengine/godot/releases/download/$GodotVer"
function Unzip($archive, $dest) {
  # Expand-Archive in PS 5.1 only accepts files named *.zip; Godot's templates come as .tpz.
  $zip = $archive
  if ([IO.Path]::GetExtension($archive) -ne '.zip') { $zip = "$archive.zip"; Move-Item $archive $zip -Force }
  Expand-Archive -Path $zip -DestinationPath $dest -Force
  Remove-Item $zip -Force
}
try {
  if ($env:GODOT) { $Godot = $env:GODOT }
  elseif ($OnWindows) {
    $Godot = Join-Path $BinDir "Godot_v${GodotVer}_win64_console.exe"
    if (-not (Test-Path $Godot)) {
      Step 'Downloading Godot editor (~50 MB, first run only)'
      $zip = Join-Path $BinDir 'godot.zip'
      Invoke-WebRequest "$Base/Godot_v${GodotVer}_win64.exe.zip" -OutFile $zip -UseBasicParsing
      Unzip $zip $BinDir
    }
  } else {
    if ((Run 'bash' @((Join-Path $Root 'tools/get_godot.sh'))) -ne 0) { Fail 'Downloading Godot failed.' }
    $Godot = Join-Path $BinDir 'godot'
  }
  $TplDir = if ($OnWindows) { Join-Path $env:APPDATA "Godot\export_templates\$TplVer" }
            elseif ($OnMac) { Join-Path $HOME "Library/Application Support/Godot/export_templates/$TplVer" }
            else { Join-Path $HOME ".local/share/godot/export_templates/$TplVer" }
  if (-not (Test-Path (Join-Path $TplDir 'windows_release_x86_64.exe'))) {
    Step 'Downloading export templates (~1 GB, first run only)'
    $tpz = Join-Path $BinDir 'templates.tpz'
    Invoke-WebRequest "$Base/Godot_v${GodotVer}_export_templates.tpz" -OutFile $tpz -UseBasicParsing
    $tmp = Join-Path $BinDir 'tpl'
    if (Test-Path $tmp) { Remove-Item $tmp -Recurse -Force }
    Unzip $tpz $tmp
    New-Item -ItemType Directory -Force $TplDir | Out-Null
    Get-ChildItem (Join-Path $tmp 'templates') | Move-Item -Destination $TplDir -Force
    Remove-Item $tmp -Recurse -Force
  }
} catch { Fail "Could not fetch Godot or its export templates: $($_.Exception.Message)" }
if (-not (Test-Path $Godot)) { Fail "Godot not found at $Godot" }

# --- stamp, import, export ----------------------------------------------------
$Info = Join-Path $Root 'build_info.json'
$Out = Join-Path $Builds $Name
$ZipPath = Join-Path $Builds "$Name.zip"
try {
  $json = '{"version":"' + $Version + '","sha":"' + $Sha + '","config":"' + $Config + '","built":"' + (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ') + '"}'
  [IO.File]::WriteAllText($Info, $json, (New-Object Text.UTF8Encoding $false))   # no BOM (PS 5.1 -Encoding utf8 adds one)
  if (Test-Path $Out) { Remove-Item $Out -Recurse -Force }
  New-Item -ItemType Directory -Force $Out | Out-Null

  Step 'Importing project'
  # Godot 4.3's first --import of a fresh checkout hangs when it has to discover a GDExtension
  # (GodotSteam) itself; telling it about the extensions up front avoids that.
  $extList = Join-Path $Root '.godot/extension_list.cfg'
  if (-not (Test-Path $extList)) {
    New-Item -ItemType Directory -Force (Join-Path $Root '.godot') | Out-Null
    $exts = Get-ChildItem (Join-Path $Root 'addons') -Recurse -Filter '*.gdextension' -ErrorAction SilentlyContinue |
      ForEach-Object { 'res://' + $_.FullName.Substring($Root.Length + 1).Replace('\', '/') }
    [IO.File]::WriteAllLines($extList, [string[]]$exts)
  }
  Run $Godot @('--headless', '--path', $Root, '--import') | Out-Null   # exit code is unreliable on first import; export checks below
  Step 'Exporting Windows build'
  $mode = if ($Config -eq 'Development') { '--export-debug' } else { '--export-release' }
  $code = Run $Godot @('--headless', '--path', $Root, $mode, 'Windows', (Join-Path $Out 'ResurrectionGuys.exe'))
  if (Select-String -Path $Log -Pattern 'SCRIPT ERROR|Parse Error|Failed to load script' -Quiet) { Fail 'A game script failed to compile (see SCRIPT ERROR / Parse Error above).' }
  if ($code -ne 0 -or -not (Test-Path (Join-Path $Out 'ResurrectionGuys.exe'))) { Fail "Godot export failed (exit code $code)." }

  # P2P SDK runtime: Steam (dev App ID 480 "Spacewar" until we have our own).
  Set-Content (Join-Path $Out 'steam_appid.txt') '480' -NoNewline
  $steam = Join-Path $Root 'third_party/steam/win64'
  # The Steam runtime (GodotSteam DLL + steam_api64.dll) is exported by addons/godotsteam itself.
  if (Test-Path $steam) { Copy-Item (Join-Path $steam '*') $Out -Recurse -Force }
  if (-not (Test-Path (Join-Path $Out 'steam_api64.dll'))) { Write-Host 'Warning: steam_api64.dll missing from the package; online play (Host / Join by Code) will not work.' -ForegroundColor Yellow }
  Copy-Item (Join-Path $Root 'VERSION') $Out

  Step 'Zipping'
  if (Test-Path $ZipPath) { Remove-Item $ZipPath -Force }
  Compress-Archive -Path (Join-Path $Out '*') -DestinationPath $ZipPath
  Set-Content (Join-Path $Builds 'latest.txt') "$Name.zip" -NoNewline
} catch {
  Fail $_.Exception.Message
} finally {
  if (Test-Path $Info) { Remove-Item $Info -Force }
}

if ($Release) {
  Step 'Uploading GitHub release'
  $tag = "build-$Version-$Sha"
  & gh release create $tag $ZipPath --title $Name --notes "Packaged Windows $Config build $Name." --target "$(Invoke-GitQuiet @('rev-parse', 'HEAD'))"
}
Write-Host "BUILD OK: builds/$Name.zip" -ForegroundColor Green
