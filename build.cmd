@echo off
rem One-step Windows build: double-click or run "build.cmd [Development]".
rem Runs build.ps1 with the execution policy bypassed for this run only (stock Windows blocks .ps1 scripts).
set CFG=%1
if "%CFG%"=="" set CFG=Shipping
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0build.ps1" -Config %CFG%
set RC=%ERRORLEVEL%
if "%RC%"=="0" (echo Build finished OK.) else (echo Build FAILED - see builds\build.log)
rem Keep the window open so a double-click shows the result (skipped on CI servers).
if not defined CI pause
exit /b %RC%
