@echo off
setlocal
title Anime Local
cd /d "%~dp0"

where node >nul 2>&1
if errorlevel 1 (
  echo Node.js no esta instalado o no esta en el PATH.
  echo Descargalo desde https://nodejs.org y vuelve a ejecutar este archivo.
  pause
  exit /b 1
)

where npm >nul 2>&1
if errorlevel 1 (
  echo npm no esta disponible. Reinstala Node.js desde https://nodejs.org
  pause
  exit /b 1
)

if not exist "node_modules\" (
  echo Instalando dependencias por primera vez...
  call npm install
  if errorlevel 1 (
    echo No se pudieron instalar las dependencias.
    pause
    exit /b 1
  )
)

echo Iniciando Anime Local...
echo El navegador se abrira automaticamente.
echo Deja esta ventana abierta. Pulsa Ctrl+C o cierrala para detener la app.
echo.
call npm run dev -- --open
pause
