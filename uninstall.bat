@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"
title ARA Gateway - Uninstall
where node >nul 2>nul || (echo [ARA] Node.js was not found. & pause & exit /b 1)
node scripts\bootstrap.js uninstall %*
set CODE=%ERRORLEVEL%
echo.
pause
exit /b %CODE%
