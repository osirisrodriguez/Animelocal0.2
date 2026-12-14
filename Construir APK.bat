@echo off
setlocal
title Anime Local - Construir APK
cd /d "%~dp0"

where node >nul 2>&1
if errorlevel 1 (
  echo Node.js no esta instalado o no esta en el PATH.
  echo Descargalo desde https://nodejs.org y vuelve a ejecutar este archivo.
  pause
  exit /b 1
)

if not exist "node_modules\" (
  echo Instalando dependencias...
  call npm install
  if errorlevel 1 (
    echo No se pudieron instalar las dependencias.
    pause
    exit /b 1
  )
)

if not defined ANDROID_HOME (
  if exist "%LOCALAPPDATA%\Android\Sdk" set "ANDROID_HOME=%LOCALAPPDATA%\Android\Sdk"
)
if not defined ANDROID_SDK_ROOT if defined ANDROID_HOME set "ANDROID_SDK_ROOT=%ANDROID_HOME%"

if not defined ANDROID_HOME (
  echo No se encontro el Android SDK.
  echo Instala Android Studio desde https://developer.android.com/studio
  pause
  exit /b 1
)

echo Compilando la app web...
call npm run build
if errorlevel 1 (
  echo Fallo la compilacion web.
  pause
  exit /b 1
)

echo Sincronizando con Android...
call npx cap sync android
if errorlevel 1 (
  echo Fallo la sincronizacion con Android.
  pause
  exit /b 1
)

echo Generando APK (la primera vez puede tardar varios minutos)...
pushd android
call gradlew.bat assembleDebug
if errorlevel 1 (
  popd
  echo Fallo la compilacion del APK.
  pause
  exit /b 1
)
popd

copy /Y "android\app\build\outputs\apk\debug\app-debug.apk" "Anime Local.apk" >nul
if errorlevel 1 (
  echo El APK se genero pero no se pudo copiar a la carpeta del proyecto.
  pause
  exit /b 1
)

echo.
echo APK listo: "%~dp0Anime Local.apk"
echo Copialo al telefono e instalalo (permite "Instalar apps desconocidas").
echo Para usar tus peliculas, conecta la memoria USB-C y elige la carpeta
echo desde "Abrir carpeta" en la app.
echo.
pause
