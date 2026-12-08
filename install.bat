@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"
title ARA Gateway - Install

where node >nul 2>nul
if errorlevel 1 (
    echo.
    echo  [ARA] Node.js was not found. Install Node.js 18.17 or newer from https://nodejs.org and run this again.
    echo.
    pause
    exit /b 1
)

node scripts\bootstrap.js install %*
set CODE=%ERRORLEVEL%
echo.
pause
exit /b %CODE%
