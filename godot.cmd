@echo off
rem Makes "godot ..." work in this folder on Windows with no Godot installed: Windows looks for
rem commands in the current folder first, so Ballast's build command
rem   godot --headless --export-release "Web" build/index.html
rem runs this file. It fetches the pinned Godot 4.3 (first run only) and passes every argument on.
setlocal
set "RG_GODOT=%~dp0.godot-bin\Godot_v4.3-stable_win64_console.exe"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0tools\get_godot.ps1"
if errorlevel 1 exit /b 1
if not exist "%~dp0build" mkdir "%~dp0build"
"%RG_GODOT%" %*
exit /b %ERRORLEVEL%
