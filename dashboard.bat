@echo off
cd /d "%~dp0"
node scripts\bootstrap.js dashboard %*
