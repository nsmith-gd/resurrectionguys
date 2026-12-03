@echo off
rem Makes "godot ..." work in this folder on Windows with no Godot installed: Windows looks for
rem commands in the current folder first, so Ballast's build command
rem   godot --headless --export-release "Web" build/index.html
rem runs this file. It fetches the pinned Godot 4.3 (first run only) and passes every argument on.
rem Godot runs through tools\godot_run.ps1 (output to files), never straight from this batch file:
rem its exit would leave cmd stuck on "Terminate batch job (Y/N)?".
setlocal
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0tools\get_godot.ps1"
if errorlevel 1 exit /b 1
if not exist "%~dp0build" mkdir "%~dp0build"
rem A fresh clone has never been imported: import first (exporting an unimported project can hang).
if not exist "%~dp0.godot\imported" (
  echo [godot.cmd] First run in this folder: importing the project...
  powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0tools\godot_run.ps1" --headless --path "%~dp0." --import
)
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0tools\godot_run.ps1" %*
exit /b %ERRORLEVEL%
