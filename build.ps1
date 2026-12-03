<#
.SYNOPSIS
  One-step packaged Windows build of Resurrection Guys.
.DESCRIPTION
  Fetches the pinned Godot 4.3 editor + export templates (first run only, ~1 GB) and the pinned
  GodotSteam GDExtension, stamps the version and git sha into the game, exports the Windows build
  to build\windows\, boots it headless to check it reaches the menu+plot showing that version,
  and zips it as
    builds\ResurrectionGuys-<version>-<gitsha>.zip
  (Development builds get a "-dev" suffix). builds\latest.txt names the newest zip and
  builds\build.log holds the full engine output of the last run.
  The zip is self-contained: unzip anywhere and run ResurrectionGuys.exe (no editor needed).

  Works in Windows PowerShell 5.1 (stock Windows) and PowerShell 7+ (Windows/Linux/macOS).
  On Windows, build.cmd runs this script without needing to change the execution policy.
.PARAMETER Config
  Shipping (release export, default) or Development (debug export: console + error output).
.PARAMETER Release
  Also upload the zip as a GitHub release asset (needs the gh CLI, logged in).
.EXAMPLE
  .\build.cmd
  .\build.ps1 -Config Development
#>
param(
  [ValidateSet('Shipping', 'Development')][string]$Config = 'Shipping',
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
  $p = Start-Process -FilePath $exe -ArgumentList $quoted -NoNewWindow -PassThru `
       -RedirectStandardOutput $out -RedirectStandardError $err
  $null = $p.Handle   # Windows PowerShell 5 only keeps ExitCode if the handle is opened while the process runs
  if (-not $p.WaitForExit(900000)) {   # 15 min: never hang forever
    try { $p.Kill() } catch {}
    Add-Content $Log "(timed out after 15 minutes)"; $p.WaitForExit(); Remove-Item $out, $err -ErrorAction SilentlyContinue; return 124
  }
  $p.WaitForExit()
  Get-Content $out, $err | Where-Object { $_ -notmatch 'mesh_storage\.h|Parameter "m" is null|savepack: ' } | Add-Content $Log
  Remove-Item $out, $err -ErrorAction SilentlyContinue
  $code = $p.ExitCode; if ($null -eq $code) { $code = -1 }
  return $code
}

# (Not named "Git": PowerShell names are case-insensitive, so that would shadow git itself.)
function Invoke-GitQuiet([string[]]$argv) {
  $exe = (Get-Command git -CommandType Application | Select-Object -First 1).Source
  $prev = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
  try { $r = & $exe -C $Root @argv 2>$null } finally { $ErrorActionPreference = $prev }
  return $r
}

# --- version + git sha --------------------------------------------------------
if (-not (Get-Command git -ErrorAction SilentlyContinue)) { Fail 'git is not installed or not on PATH (the git sha is part of the build name).' }
$Version = (Get-Content (Join-Path $Root 'VERSION') -Raw).Trim()
$Sha = "$(Invoke-GitQuiet @('rev-parse', '--short=7', 'HEAD'))".Trim()
if (-not $Sha) { Fail 'Not a git checkout: the git sha is part of the build name.' }
if (Invoke-GitQuiet @('status', '--porcelain', '--untracked-files=no')) { $Sha = "$Sha-dirty" }
$Name = "ResurrectionGuys-$Version-$Sha" + $(if ($Config -eq 'Development') { '-dev' } else { '' })
Step "Building $Name ($Config)"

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

# --- GodotSteam (Steam runtime), pinned + sha256-checked (same as tools/get_steam.sh) ---
Step 'Fetching GodotSteam (Steam runtime)'
$GsVer = '4.15'
$GsUrl = 'https://codeberg.org/godotsteam/godotsteam/releases/download/v4.15-gde/godotsteam-4.15-gdextension-plugin-4.1-4.3.zip'
$GsSha = '678f67e68b9c4b732c1b6c69b1a9f362b74e80f0a103dc63953583a5de6ee173'
$GsDest = Join-Path $Root 'addons/godotsteam'
$GsStamp = Join-Path $GsDest '.version'
$GsExt = Join-Path $GsDest 'godotsteam.gdextension'
try {
  $have = (Test-Path $GsStamp) -and (Test-Path $GsExt) -and ((Get-Content $GsStamp -Raw).Trim() -eq $GsSha)
  if (-not $have) {
    $gsZip = Join-Path $BinDir "godotsteam-$GsVer.zip"
    if (-not ((Test-Path $gsZip) -and ((Get-FileHash $gsZip -Algorithm SHA256).Hash -eq $GsSha))) {
      Invoke-WebRequest $GsUrl -OutFile $gsZip -UseBasicParsing
      if ((Get-FileHash $gsZip -Algorithm SHA256).Hash -ne $GsSha) { Remove-Item $gsZip -Force; throw 'GodotSteam zip checksum mismatch' }
    }
    $tmp = Join-Path $BinDir 'gs'
    if (Test-Path $tmp) { Remove-Item $tmp -Recurse -Force }
    Expand-Archive -Path $gsZip -DestinationPath $tmp -Force
    $src = Join-Path $tmp 'addons/godotsteam'
    New-Item -ItemType Directory -Force $GsDest | Out-Null
    foreach ($d in 'win64', 'linux64') {
      $dd = Join-Path $GsDest $d
      if (Test-Path $dd) { Remove-Item $dd -Recurse -Force }
      Copy-Item (Join-Path $src $d) $GsDest -Recurse -Force
    }
    Copy-Item (Join-Path $src 'godotsteam.gdextension') $GsDest -Force
    Copy-Item (Join-Path $src 'license.txt') (Join-Path $GsDest 'GODOTSTEAM_LICENSE.txt') -Force
    Set-Content $GsStamp $GsSha -NoNewline
    Remove-Item $tmp -Recurse -Force
  }
} catch {
  if ($env:RG_REQUIRE_STEAM -eq '1') { Fail "Could not fetch GodotSteam (RG_REQUIRE_STEAM=1): $($_.Exception.Message)" }
  Write-Host "Note: could not fetch GodotSteam ($($_.Exception.Message)); packaging without the Steam runtime (direct-connect play still works)." -ForegroundColor Yellow
  if (Test-Path $GsExt) { Remove-Item $GsExt -Force }   # a .gdextension without its libraries would log load errors
}

# Register the extension with the editor up front. Godot 4.3's headless --import hangs when it discovers a
# brand-new GDExtension mid-scan (it never quits); with it already in .godot/extension_list.cfg it just loads.
$ExtList = Join-Path $Root '.godot/extension_list.cfg'
$GsRes = 'res://addons/godotsteam/godotsteam.gdextension'
New-Item -ItemType Directory -Force (Join-Path $Root '.godot') | Out-Null
$lines = @(if (Test-Path $ExtList) { Get-Content $ExtList | Where-Object { $_ -and $_ -ne $GsRes } })
if (Test-Path $GsExt) { $lines += $GsRes }
[IO.File]::WriteAllText($ExtList, (($lines | ForEach-Object { "$_`n" }) -join ''), (New-Object Text.UTF8Encoding $false))

# --- stamp, import, export to build\windows -----------------------------------
$Info = Join-Path $Root 'build_info.json'
$Out = Join-Path $Root 'build/windows'
$Exe = Join-Path $Out 'ResurrectionGuys.exe'
$ZipPath = Join-Path $Builds "$Name.zip"
try {
  $json = '{"version":"' + $Version + '","sha":"' + $Sha + '","config":"' + $Config + '","built":"' + (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ') + '"}'
  [IO.File]::WriteAllText($Info, $json, (New-Object Text.UTF8Encoding $false))   # no BOM (PS 5.1 -Encoding utf8 adds one)
  if (Test-Path $Out) { Remove-Item $Out -Recurse -Force }
  New-Item -ItemType Directory -Force $Out | Out-Null

  Step 'Importing project'
  if ((Run $Godot @('--headless', '--path', $Root, '--import')) -eq 124) { Fail 'Importing the project hung for 15 minutes.' }   # other exit codes are unreliable on first import; export checks below
  Step 'Exporting Windows build to build\windows'
  $mode = if ($Config -eq 'Development') { '--export-debug' } else { '--export-release' }
  $code = Run $Godot @('--headless', '--path', $Root, $mode, 'Windows', $Exe)
  if (Select-String -Path $Log -Pattern 'SCRIPT ERROR|Parse Error|Failed to load script' -Quiet) { Fail 'A game script failed to compile (see SCRIPT ERROR / Parse Error above).' }
  if (-not (Test-Path $Exe)) { Fail "Godot export failed: no exe was written (exit code $code)." }
  if ($code -ne 0 -and $code -ne -1) { Fail "Godot export failed (exit code $code)." }  # -1 = exit code unavailable; the exe exists
  Set-Content (Join-Path $Out 'steam_appid.txt') '480' -NoNewline   # Valve's Spacewar dev App ID until we have our own
  Copy-Item (Join-Path $Root 'VERSION') $Out
  $steam = if (Test-Path (Join-Path $Out 'steam_api64.dll')) { 'bundled' } else { 'not bundled' }

  # Boot the exported game headless: it must reach the menu+plot and show this version.
  Step 'Boot check: running the exported game headless'
  $bootLog = Join-Path $Builds 'boot.log'
  if (Test-Path $bootLog) { Remove-Item $bootLog -Force }
  if ($OnWindows) {
    $p = Start-Process -FilePath $Exe -ArgumentList '--headless', '--log-file', "`"$bootLog`"", '--', '--boot-check' -WorkingDirectory $Out -NoNewWindow -Wait -PassThru `
         -RedirectStandardOutput "$bootLog.out" -RedirectStandardError "$bootLog.err"
    $code = $p.ExitCode
    if (-not (Test-Path $bootLog)) { Get-Content "$bootLog.out", "$bootLog.err" | Set-Content $bootLog }
    Remove-Item "$bootLog.out", "$bootLog.err" -ErrorAction SilentlyContinue
  } else {
    # Can't run a Windows exe here: boot its embedded data with the pinned editor (as build.sh does).
    $code = Run $Godot @('--headless', '--main-pack', $Exe, '--', '--boot-check')
    Get-Content $Log -Tail 60 | Set-Content $bootLog
  }
  $boot = (Get-Content $bootLog | Where-Object { $_ -notmatch 'mesh_storage\.h|Parameter "m" is null' }) -join "`n"
  Add-Content $Log $boot
  $want = "v$Version ($Sha)"
  if ($boot -match 'SCRIPT ERROR|Parse Error') { Fail 'Script errors while booting the exported game.' }
  if ($code -ne 0 -or $boot -notmatch 'BOOT CHECK PASS') { Fail "The exported game did not boot to the menu and plot (exit $code)." }
  if (-not ($boot -split "`n" | Where-Object { $_ -match 'BOOT CHECK PASS' -and $_.Contains("version=$want") })) { Fail "The exported game shows the wrong version (wanted `"$want`")." }
  Write-Host "   boots to the menu and plot, menu shows `"$want`"; Steam runtime $steam"

  Step "Zipping builds\$Name.zip"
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
Write-Host "BUILD OK: builds/$Name.zip ($((Get-ChildItem $Out | ForEach-Object Name) -join ' '))" -ForegroundColor Green
