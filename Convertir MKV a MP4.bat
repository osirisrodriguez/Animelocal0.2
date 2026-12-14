@echo off
setlocal EnableExtensions
title Convertir MKV a MP4
cd /d "%~dp0"

set "OK=0"
set "SKIP=0"
set "FAIL=0"

set "FFMPEG="
if exist "%~dp0ffmpeg.exe" set "FFMPEG=%~dp0ffmpeg.exe"
if not defined FFMPEG (
  for /f "delims=" %%I in ('where ffmpeg 2^>nul') do (
    if not defined FFMPEG set "FFMPEG=%%I"
  )
)

if not defined FFMPEG (
  echo.
  echo No se encontro ffmpeg.
  echo.
  echo Opcion 1: instala ffmpeg con Winget:
  echo     winget install Gyan.FFmpeg
  echo Opcion 2: copia ffmpeg.exe junto a este archivo.
  echo.
  pause
  exit /b 1
)

if not "%~1"=="" (
  for %%A in (%*) do call :processArg "%%~fA"
  goto summary
)

echo.
echo === Convertir MKV a MP4 ===
echo.
echo Arrastra una carpeta o un archivo .mkv sobre este archivo,
echo o escribe una ruta y pulsa Enter.
echo Si solo pulsas Enter se usa esta carpeta:
echo   %~dp0
echo.
set "TARGET="
set /p "TARGET=Ruta: "
if not defined TARGET set "TARGET=%~dp0"
call :processArg "%TARGET%"
goto summary

:processArg
set "TARGET=%~1"
set "TARGET=%TARGET:"=%"
if "%TARGET%"=="" exit /b 0
pushd "%TARGET%" >nul 2>&1
if errorlevel 1 goto processFile
set "FOLDER=%CD%"
popd
call :convertFolder "%FOLDER%"
exit /b 0
:processFile
call :convertFile "%TARGET%"
exit /b 0

:convertFolder
set "FOLDER=%~1"
echo.
echo Buscando archivos .mkv en:
echo   %FOLDER%
echo.
for /r "%FOLDER%" %%F in (*.mkv) do call :convertFile "%%~fF"
exit /b 0

:convertFile
set "INPUT=%~1"
if not exist "%INPUT%" (
  echo [ERROR] No existe: "%INPUT%"
  set /a FAIL+=1
  exit /b 1
)
if /i not "%~x1"==".mkv" exit /b 0
set "OUTPUT=%~dpn1.mp4"
if exist "%OUTPUT%" (
  echo [OMITIDO] Ya existe: "%~nx1"
  set /a SKIP+=1
  exit /b 0
)
echo [CONVIRTIENDO] %~nx1
"%FFMPEG%" -hide_banner -loglevel error -stats -y -i "%INPUT%" -map 0:V:0 -map 0:a:0? -c:v libx264 -preset medium -crf 20 -pix_fmt yuv420p -c:a aac -b:a 192k -movflags +faststart "%OUTPUT%"
if errorlevel 1 (
  echo [ERROR] No se pudo convertir: "%~nx1"
  if exist "%OUTPUT%" del /q "%OUTPUT%" >nul 2>&1
  set /a FAIL+=1
  exit /b 1
)
echo [LISTO] %~nx1 -^> %~n1.mp4
set /a OK+=1
exit /b 0

:summary
echo.
echo === Resumen ===
echo Convertidos: %OK%
echo Omitidos (ya existian): %SKIP%
echo Errores: %FAIL%
echo.
echo Los .mp4 quedaron junto a cada .mkv original.
echo Los subtitulos integrados en el MKV no se copian; usa un .srt con el mismo nombre.
echo.
pause
exit /b 0
