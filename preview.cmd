@echo off
setlocal
cd /d "%~dp0"
title Xian Portal - Local preview
set "PORT=3178"
set "PUBLIC_ORIGIN=http://127.0.0.1:3178"
set "ENABLE_CHAT=0"
set "BOT_ROOT=%CD%\preview-empty"
set "XIAN_ACCOUNTS=%CD%\preview-empty\accounts"
set "NODE_EXE=node"
if exist "%LOCALAPPDATA%\Programs\node-v24.24.0-win-x64\node.exe" set "NODE_EXE=%LOCALAPPDATA%\Programs\node-v24.24.0-win-x64\node.exe"
"%NODE_EXE%" -e "if(Number(process.versions.node.split('.')[0]) < 24)process.exit(1)" || goto missing
echo Open http://127.0.0.1:3178/ in your browser. Ctrl+C to stop.
"%NODE_EXE%" server.mjs
if errorlevel 1 pause
exit /b
:missing
echo Please install Node.js 24 LTS, or open index.html for a static preview.
pause
