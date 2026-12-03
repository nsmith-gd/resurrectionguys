<#
  Runs the pinned Godot with the given arguments for godot.cmd, the way build.ps1
  does: through Start-Process with its output going to files, then printed. Run straight from a
  batch file, Godot's exit sends the console a Ctrl+C that leaves cmd asking "Terminate batch job
  (Y/N)?" and waiting forever. Exit code = Godot's. A run longer than 30 minutes is stopped (124).
#>
$ErrorActionPreference = 'Stop'
$Root = Split-Path $PSScriptRoot -Parent
# The plain (windowed) build, not the _console wrapper: the wrapper shares the console and on exit
# sends it a Ctrl+C/Break, which stops cmd at "Terminate batch job (Y/N)?" (seen on CI).
$Godot = Join-Path $Root '.godot-bin\Godot_v4.3-stable_win64.exe'
$argv = @($args | ForEach-Object { "$_" })
$quoted = $argv | ForEach-Object { if ($_ -match '[\s"]') { '"' + ($_ -replace '"', '\"') + '"' } else { $_ } }
$out = [IO.Path]::GetTempFileName(); $err = [IO.Path]::GetTempFileName()
$p = Start-Process -FilePath $Godot -ArgumentList $quoted -WorkingDirectory (Get-Location).Path -NoNewWindow -PassThru `
     -RedirectStandardOutput $out -RedirectStandardError $err
$null = $p.Handle   # Windows PowerShell 5 only keeps ExitCode if the handle is opened while it runs
$code = 0
if (-not $p.WaitForExit(1800000)) { try { $p.Kill() } catch {}; Write-Host '[godot.cmd] Godot ran for 30 minutes; stopped.'; $code = 124 }
else { $p.WaitForExit(); $code = $p.ExitCode; if ($null -eq $code) { $code = 0 } }
Get-Content $out, $err | Where-Object { $_ -notmatch 'mesh_storage\.h|Parameter "m" is null|savepack: step|reimport: step' } | ForEach-Object { Write-Host $_ }
Remove-Item $out, $err -ErrorAction SilentlyContinue
exit $code
