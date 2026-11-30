@echo off
setlocal
cd /d "%~dp0"
where node.exe >nul 2>nul
if errorlevel 1 (
    echo Instale o Node.js 22 ou mais recente para abrir o jogo.
    pause
    exit /b 1
)
set "PORT=10000"
node server.mjs --abrir
pause
