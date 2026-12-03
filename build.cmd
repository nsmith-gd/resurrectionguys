@echo off
rem One-step Windows build: double-click or run "build.cmd [Development]".
rem Runs build.ps1 with the execution policy bypassed for this run only (stock Windows blocks .ps1 scripts).
set CFG=%1
if "%CFG%"=="" set CFG=Shipping
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0build.ps1" -Config %CFG%
set RC=%ERRORLEVEL%
if "%RC%"=="0" (echo Build finished OK.) else (echo Build FAILED - see builds\build.log)
rem Keep the window open so a double-click shows the result. "timeout /t -1" waits for a key in a
rem console window but returns at once when run by a build server (no console input), unlike pause.
if not defined CI timeout /t -1 2>nul
exit /b %RC%
