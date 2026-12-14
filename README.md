# Anime Local

Reproductor local de anime, series y películas. Funciona directamente en el navegador con archivos de tu equipo: no hay servidores, cuentas ni subidas.

## Características

- Carga de una carpeta completa (`webkitdirectory`) o de archivos sueltos.
- Arrastrar y soltar carpetas o archivos para abrir la biblioteca.
- Agrupación automática por serie usando la ruta relativa de las carpetas.
- Detección de películas y series por nombre de carpeta y patrón de episodios.
- Reproductor con controles nativos, reanudación automática y guardado de progreso.
- Lista de episodios con búsqueda, duración, progreso y salto al episodio activo.
- Episodio siguiente/anterior y reproducción automática del siguiente.
- Velocidad de reproducción (0.75x a 2x).
- Sección **Continuar viendo** con miniaturas y porcentaje.
- Portada, miniatura y fondo por serie (`cover`, `poster`, `fondovideo` o el nombre de la carpeta).
- Subtítulos `.srt` y `.vtt` con el mismo nombre del video (se convierten a WebVTT al vuelo).
- Géneros manuales por serie, ocultar series y vista de ocultos.
- Tema especial de Navidad para carpetas con nombres como `Navidad`, `Christmas`, `Xmas` o `Santa`.
- Pantalla de inactividad después de 2 minutos y atajos de teclado en el reproductor.
- Todo el estado se guarda en `localStorage`; los videos nunca salen del equipo.

## Requisitos

- Node.js 18 o superior.
- Chrome o Edge de escritorio (recomendado para la mejor compatibilidad de códecs).
- Un navegador con soporte para `webkitdirectory`, object URLs y `file.text()`.

## Uso

```bash
npm install
npm run dev
```

En Windows también puedes hacer doble clic en `Abrir Anime Local.bat`: instala las dependencias la primera vez, inicia el servidor y abre el navegador automáticamente. Deja la ventana abierta mientras uses la app.

Abre la URL que muestra Vite, pulsa **Abrir carpeta** y selecciona la carpeta que contiene tus series o películas. También puedes arrastrarla sobre la ventana.

Para probar la versión compilada:

```bash
npm run build
npm run preview
```

### Biblioteca web automática

La versión web carga sola las carpetas de contenido y las muestra juntas:

- `Escritorio\Entretenimiento`.
- La carpeta `Entretenimiento` de las demás unidades detectadas (por ejemplo la memoria USB `D:\Entretenimiento`).
- Si una unidad no tiene `Entretenimiento`, busca una carpeta `PELICULAS NAVIDEÑAS` en su raíz.

Los archivos se agrupan por carpeta como siempre, así que las series y `PELICULAS NAVIDEÑAS` que existan en el escritorio y en la memoria se combinan en una sola vista. Si usas **Abrir carpeta** o **Abrir archivos**, esa selección se suma a la biblioteca automática en lugar de reemplazarla.

El servidor de Vite expone los archivos con soporte de `Range` para que el reproductor pueda buscar y reanudar. Para elegir rutas manualmente, define una o varias separadas por `;`:

```powershell
$env:ANIME_LOCAL_WEB_FOLDER = 'C:\Mis Videos;E:\Otra carpeta'
npm run dev
```

- Funciona con `npm run dev` y `npm run preview` (no con un `dist` servido por otro servidor, que no tiene acceso al disco).
- Solo se incluyen las extensiones que entiende la app (videos, imágenes, `.srt` y `.vtt`); el resto se ignora.
- La conexión de la memoria debe ser visible para Windows para que Node pueda leerla. En Android se sigue usando **Abrir carpeta** y el selector del sistema.
- Si los archivos están en OneDrive y aún no se han descargado, Windows puede tardar en abrirlos la primera vez.

## Formatos

- Video: `mp4`, `mkv`, `webm`, `m4v`, `mov`, `avi`, `ogv`.
- Subtítulos: `srt`, `vtt`.
- Imágenes: `jpg`, `jpeg`, `png`, `webp`, `gif`.

La compatibilidad real depende de los códecs que soporte el navegador. Los archivos MKV con HEVC/H.265 o algunos códecs de audio pueden no reproducirse. En ese caso convierte el archivo con el script incluido:

- Arrastra una carpeta o un `.mkv` sobre `Convertir MKV a MP4.bat`, o haz doble clic y escribe una ruta.
- Convierte de forma recursiva a H.264 + AAC y crea el `.mp4` junto al `.mkv` original.
- Requiere `ffmpeg` en el `PATH` (`winget install Gyan.FFmpeg`) o un `ffmpeg.exe` junto al script.

También puedes hacerlo manualmente:

```bash
ffmpeg -i entrada.mkv -c:v libx264 -pix_fmt yuv420p -c:a aac -movflags +faststart salida.mp4
```

## Estructura de carpetas

La app agrupa los videos por la ruta relativa. Por ejemplo:

```text
Anime/
  One Piece/
    Temporada 1/
      One Piece - 01.mp4
      One Piece - 01.srt
  Películas/
    Mi película.mp4
    cover.jpg
```

- En rutas de tres o más niveles se usa el segundo segmento como nombre de serie (`One Piece`).
- En rutas de dos niveles se usa el primer segmento.
- Los archivos sueltos sin ruta se agrupan en `General`.

## Android (APK)

La misma app se puede instalar en Android (Capacitor). En el teléfono la biblioteca se elige con el selector del sistema (SAF), lo que permite leer memorias USB-C/OTG, y los videos se reproducen con ExoPlayer (Media3), que admite MKV, HEVC y subtítulos `.srt` sin convertirlos.

### Construir el APK

Requisitos: Node.js, JDK 21 y Android SDK (Android Studio).

- En Windows, haz doble clic en `Construir APK.bat`. Genera `Anime Local.apk` en esta carpeta.
- Manualmente:

```bash
npm install
npm run android:apk
```

El APK también queda en `android/app/build/outputs/apk/debug/app-debug.apk`. Cópialo al teléfono e instálalo (activa "Instalar apps desconocidas"). Es un APK de depuración: sirve para uso personal sin firmar nada más.

### Uso con USB-C (OTG)

1. Conecta la memoria USB-C al teléfono.
2. Abre la app y pulsa **Abrir carpeta**.
3. Elige la unidad USB y la carpeta con tus series o películas, y concede el permiso.
4. La app conserva el permiso y vuelve a cargar la biblioteca la próxima vez que la abras.

Notas:

- Si la unidad no aparece, comprueba que el teléfono tenga OTG activado y que la memoria use un sistema de archivos compatible (exFAT o FAT32).
- En algunos dispositivos no se puede elegir la raíz de la unidad; selecciona la carpeta que contiene los videos.
- Al reproducir se abre un reproductor a pantalla completa en horizontal con controles propios, subtítulos y auto-siguiente.
- La primera vez que se abre una biblioteca grande, calcular las duraciones puede tardar unos segundos.
- El progreso y las preferencias se guardan en la app y se conservan entre sesiones.

### Diferencias con la versión web

- No hay arrastrar y soltar: se usa el selector de carpetas del sistema.
- Los videos se reproducen con ExoPlayer en una actividad nativa, no con el `<video>` del WebView.
- Los formatos dependen de ExoPlayer y del dispositivo: MKV/HEVC/AV1 (según decodificadores de hardware) y audio AAC/AC3/EAC3/DTS (según el teléfono). Los subtítulos `.srt` y `.vtt` se cargan desde la misma carpeta.
- En Windows la versión de navegador sigue disponible y no necesita FFmpeg si el navegador soporta el códec.

## Privacidad

- No se realiza ninguna petición de red para reproducir contenido.
- El progreso, los géneros, las series ocultas y las preferencias se guardan solo en el navegador.
- Borra los datos del sitio o usa otro navegador para restablecer la biblioteca guardada.

## Scripts

| Comando | Descripción |
| --- | --- |
| `npm run dev` | Servidor de desarrollo con recarga en caliente. |
| `npm run build` | Comprobación de TypeScript y build de producción. |
| `npm run preview` | Sirve la carpeta `dist` para probar el build. |
| `npm run cap:sync` | Compila la web y sincroniza los assets con Android. |
| `npm run android:apk` | Compila la web, sincroniza y genera el APK de depuración. |
| `npm run android:open` | Abre el proyecto Android en Android Studio. |

## Estructura del proyecto

```text
src/
  App.tsx          Orquestación de vistas, archivos, progreso e interfaz
  components/      Catálogo, tarjetas, reproductor, listas, modales e intro
  hooks/           Catálogo, reproducción, progreso, duraciones, intro e inactividad
  lib/             Agrupación de archivos, almacenamiento, subtítulos y utilidades
  lib/native.ts    Puente con el plugin Android (SAF, ExoPlayer, duraciones)
  styles.css       Tema glassmorphism, responsive y modo Navidad
  types.ts         Tipos compartidos
android/           Proyecto Android (Capacitor + plugin Java propio)
  app/src/main/java/com/animelocal/app/
    AnimePlayerPlugin.java  Plugin: selector SAF, escaneo, duraciones y reproducción
    PlayerActivity.java     Reproductor ExoPlayer a pantalla completa
    SafScanner.java         Recorrido recursivo de carpetas SAF
    LocalHttpServer.java    Servidor loopback para servir imágenes al WebView
    LibraryStore.java       Mapa de archivos nativos (uri, url, tipo)
```
