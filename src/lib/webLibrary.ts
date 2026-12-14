import { isNative, virtualFile } from './native';

interface WebLibraryFile {
  name: string;
  path: string;
  size: number;
  lastModified: number;
  url: string;
}

interface WebLibraryPayload {
  root?: string;
  files?: WebLibraryFile[];
}

let pending: Promise<File[] | null> | null = null;

/**
 * Carga la biblioteca que el servidor de Vite expone desde una carpeta del
 * equipo (por defecto `Escritorio/Entretenimiento`). Devuelve null si la app
 * se sirve sin ese middleware o si la carpeta no contiene archivos válidos.
 */
export function loadDefaultWebLibrary(): Promise<File[] | null> {
  if (isNative) return Promise.resolve(null);
  if (!pending) pending = fetchWebLibrary();
  return pending;
}

async function fetchWebLibrary(): Promise<File[] | null> {
  try {
    const response = await fetch('/__anime_local/library', { cache: 'no-store' });
    if (!response.ok) return null;

    const payload = (await response.json()) as WebLibraryPayload;
    if (!Array.isArray(payload?.files) || payload.files.length === 0) return null;

    const files: File[] = [];
    for (const meta of payload.files) {
      if (
        !meta ||
        typeof meta.name !== 'string' ||
        typeof meta.path !== 'string' ||
        typeof meta.url !== 'string'
      ) {
        continue;
      }
      files.push(
        virtualFile({
          name: meta.name,
          path: meta.path,
          size: Number(meta.size) || 0,
          lastModified: Number(meta.lastModified) || 0,
          url: meta.url,
        }),
      );
    }
    return files.length > 0 ? files : null;
  } catch {
    return null;
  }
}
