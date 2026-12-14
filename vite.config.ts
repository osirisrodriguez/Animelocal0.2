import fs from 'node:fs';
import fsp from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

const projectRoot = fileURLToPath(new URL('.', import.meta.url));

const LIBRARY_PATH = '/__anime_local/library';
const FILE_PATH = '/__anime_local/file';
const MAX_FILES = 20000;
const CACHE_MS = 4000;

const MEDIA_EXTENSIONS = new Set([
  '.mp4',
  '.mkv',
  '.webm',
  '.m4v',
  '.mov',
  '.avi',
  '.ogv',
  '.ts',
  '.srt',
  '.vtt',
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
  '.gif',
]);

const MIME_TYPES: Record<string, string> = {
  '.mp4': 'video/mp4',
  '.m4v': 'video/mp4',
  '.mkv': 'video/x-matroska',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.avi': 'video/x-msvideo',
  '.ogv': 'video/ogg',
  '.ts': 'video/mp2t',
  '.srt': 'application/x-subrip; charset=utf-8',
  '.vtt': 'text/vtt; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
};

const SKIP_DIRECTORIES = new Set([
  '$recycle.bin',
  'system volume information',
  'node_modules',
]);

interface LibraryRoot {
  folder: string;
  name: string;
}

interface WebLibraryFile {
  name: string;
  path: string;
  size: number;
  lastModified: number;
  url: string;
}

interface LibraryCache {
  at: number;
  roots: LibraryRoot[];
  files: WebLibraryFile[];
}

function isInside(parent: string, candidate: string): boolean {
  const relative = path.relative(parent, candidate);
  return relative !== '' && !relative.startsWith('..') && !path.isAbsolute(relative);
}

function findChildFolder(parent: string, matcher: (name: string) => boolean): string | null {
  try {
    for (const entry of fs.readdirSync(parent, { withFileTypes: true })) {
      if (entry.isDirectory() && matcher(entry.name)) {
        return path.join(parent, entry.name);
      }
    }
  } catch {
    // Carpeta raíz ilegible.
  }
  return null;
}

/**
 * Carpetas que se muestran en la web: la del escritorio y, automáticamente,
 * las carpetas "Entretenimiento" de otros discos (por ejemplo la memoria USB).
 * ANIME_LOCAL_WEB_FOLDER permite indicar una o varias rutas separadas por ";".
 */
function resolveRoots(): LibraryRoot[] {
  const roots: LibraryRoot[] = [];
  const seen = new Set<string>();

  const addRoot = (folder: string): void => {
    const resolved = path.resolve(folder);
    let key: string;
    try {
      key = fs.realpathSync(resolved).toLowerCase();
    } catch {
      return;
    }
    if (seen.has(key)) return;
    seen.add(key);
    roots.push({
      folder: resolved,
      name: path.basename(resolved) || 'Biblioteca',
    });
  };

  const configured = (process.env.ANIME_LOCAL_WEB_FOLDER ?? '')
    .split(';')
    .map((entry) => entry.trim())
    .filter(Boolean);

  if (configured.length > 0) {
    for (const folder of configured) addRoot(path.resolve(projectRoot, folder));
    return roots;
  }

  addRoot(path.resolve(projectRoot, '..', 'Entretenimiento'));

  for (const letter of 'DEFGHIJKLMNOPQRSTUVWXYZ') {
    const drive = `${letter}:\\`;
    if (!fs.existsSync(drive)) continue;

    const between = path.join(drive, 'Entretenimiento');
    if (fs.existsSync(between)) {
      addRoot(between);
      continue;
    }

    const christmas = findChildFolder(drive, (name) =>
      /pel[ií]culas?.*navide/i.test(name),
    );
    if (christmas) addRoot(christmas);
  }

  return roots;
}

interface Candidate {
  rootIndex: number;
  folder: string;
  relative: string;
  posixRelative: string;
  name: string;
}

async function collectLibraryFiles(roots: LibraryRoot[]): Promise<WebLibraryFile[]> {
  const candidates: Candidate[] = [];

  for (let rootIndex = 0; rootIndex < roots.length; rootIndex += 1) {
    if (candidates.length >= MAX_FILES) break;
    const root = roots[rootIndex];
    const pending: string[] = [''];

    while (pending.length > 0 && candidates.length < MAX_FILES) {
      const relativeDir = pending.pop() as string;
      const absoluteDir = relativeDir ? path.join(root.folder, relativeDir) : root.folder;
      let entries: fs.Dirent[];
      try {
        entries = await fsp.readdir(absoluteDir, { withFileTypes: true });
      } catch {
        continue;
      }

      for (const entry of entries) {
        if (entry.name.startsWith('.') || entry.isSymbolicLink()) continue;
        const relative = relativeDir
          ? path.join(relativeDir, entry.name)
          : entry.name;

        if (entry.isDirectory()) {
          if (!SKIP_DIRECTORIES.has(entry.name.toLowerCase())) pending.push(relative);
          continue;
        }
        if (!entry.isFile()) continue;

        const extension = path.extname(entry.name).toLowerCase();
        if (!MEDIA_EXTENSIONS.has(extension)) continue;

        candidates.push({
          rootIndex,
          folder: root.folder,
          relative,
          posixRelative: relative.split(path.sep).join('/'),
          name: entry.name,
        });

        if (candidates.length >= MAX_FILES) break;
      }
    }
  }

  const files: WebLibraryFile[] = [];
  const BATCH_SIZE = 64;

  for (let offset = 0; offset < candidates.length; offset += BATCH_SIZE) {
    const batch = candidates.slice(offset, offset + BATCH_SIZE);
    const batchStats = await Promise.all(
      batch.map((candidate) =>
        fsp.stat(path.join(candidate.folder, candidate.relative)).catch(() => null),
      ),
    );

    batch.forEach((candidate, index) => {
      const stats = batchStats[index];
      if (!stats || !stats.isFile()) return;
      files.push({
        name: candidate.name,
        path: `${roots[candidate.rootIndex].name}/${candidate.posixRelative}`,
        size: stats.size,
        lastModified: Math.round(stats.mtimeMs),
        url: `${FILE_PATH}?root=${candidate.rootIndex}&path=${encodeURIComponent(candidate.posixRelative)}`,
      });
    });
  }

  files.sort((a, b) =>
    a.path.localeCompare(b.path, 'es', { numeric: true, sensitivity: 'base' }),
  );
  return files;
}

type ParsedRange = { start: number; end: number };

function parseRange(header: string | undefined, size: number): ParsedRange | 'invalid' | null {
  if (!header) return null;
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!match) return 'invalid';

  const startText = match[1];
  const endText = match[2];
  if (!startText && !endText) return 'invalid';

  let start: number;
  let end: number;

  if (!startText) {
    const suffix = Number(endText);
    if (!Number.isFinite(suffix) || suffix <= 0) return 'invalid';
    start = Math.max(0, size - suffix);
    end = size - 1;
  } else {
    start = Number(startText);
    end = endText ? Number(endText) : size - 1;
  }

  if (
    !Number.isFinite(start) ||
    !Number.isFinite(end) ||
    start < 0 ||
    start > end ||
    start >= size
  ) {
    return 'invalid';
  }

  return { start, end: Math.min(end, size - 1) };
}

async function serveLibraryFile(
  root: LibraryRoot,
  relative: string,
  req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  if (!relative) {
    res.statusCode = 400;
    res.end();
    return;
  }

  let realRoot: string;
  let realTarget: string;
  try {
    realRoot = await fsp.realpath(root.folder);
    realTarget = await fsp.realpath(path.resolve(root.folder, relative));
  } catch {
    res.statusCode = 404;
    res.end();
    return;
  }

  if (
    !isInside(realRoot, realTarget) ||
    !MEDIA_EXTENSIONS.has(path.extname(realTarget).toLowerCase())
  ) {
    res.statusCode = 403;
    res.end();
    return;
  }

  let stats: fs.Stats;
  try {
    stats = await fsp.stat(realTarget);
  } catch {
    res.statusCode = 404;
    res.end();
    return;
  }

  if (!stats.isFile()) {
    res.statusCode = 404;
    res.end();
    return;
  }

  res.setHeader(
    'Content-Type',
    MIME_TYPES[path.extname(realTarget).toLowerCase()] ?? 'application/octet-stream',
  );
  res.setHeader('Accept-Ranges', 'bytes');

  if (stats.size === 0) {
    res.statusCode = 200;
    res.setHeader('Content-Length', '0');
    res.end();
    return;
  }

  const range = parseRange(req.headers.range, stats.size);
  if (range === 'invalid') {
    res.statusCode = 416;
    res.setHeader('Content-Range', `bytes */${stats.size}`);
    res.end();
    return;
  }

  const start = range ? range.start : 0;
  const end = range ? range.end : stats.size - 1;
  res.statusCode = range ? 206 : 200;
  res.setHeader('Content-Length', String(end - start + 1));
  if (range) {
    res.setHeader('Content-Range', `bytes ${start}-${end}/${stats.size}`);
  }

  if (req.method === 'HEAD') {
    res.end();
    return;
  }

  const stream = fs.createReadStream(realTarget, { start, end });
  stream.on('error', () => res.destroy());
  res.on('close', () => stream.destroy());
  stream.pipe(res);
}

function createLibraryMiddleware() {
  let cache: LibraryCache | null = null;
  let scanning: Promise<LibraryCache> | null = null;
  let knownRoots: LibraryRoot[] = resolveRoots();

  const scan = (): Promise<LibraryCache> => {
    if (scanning) return scanning;
    const roots = resolveRoots();
    knownRoots = roots;
    scanning = collectLibraryFiles(roots)
      .then((files) => {
        cache = { at: Date.now(), roots, files };
        return cache;
      })
      .finally(() => {
        scanning = null;
      });
    return scanning;
  };

  const getManifest = (): Promise<LibraryCache> => {
    if (cache && Date.now() - cache.at < CACHE_MS) return Promise.resolve(cache);
    return scan();
  };

  // Escanea en segundo plano para que la primera carga de la página sea rápida.
  void scan().catch(() => undefined);

  return async function libraryMiddleware(
    req: IncomingMessage,
    res: ServerResponse,
    next: (err?: unknown) => void,
  ) {
    let requestUrl: URL;
    try {
      requestUrl = new URL(req.url ?? '/', 'http://localhost');
    } catch {
      next();
      return;
    }

    try {
      if (requestUrl.pathname === LIBRARY_PATH) {
        const current = await getManifest();
        res.statusCode = 200;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        res.end(
          JSON.stringify({
            roots: current.roots.map((root) => root.name),
            files: current.files,
          }),
        );
        return;
      }

      if (requestUrl.pathname === FILE_PATH) {
        // Las peticiones de vídeo NUNCA deben reescanear la biblioteca: eso
        // bloqueaba el streaming varios segundos por cada rango.
        const roots = cache?.roots ?? knownRoots;
        const rootIndex = Number(requestUrl.searchParams.get('root') ?? '-1');
        const root =
          Number.isInteger(rootIndex) && rootIndex >= 0
            ? roots[rootIndex]
            : undefined;
        if (!root) {
          res.statusCode = 404;
          res.end();
          return;
        }
        await serveLibraryFile(
          root,
          requestUrl.searchParams.get('path') ?? '',
          req,
          res,
        );
        return;
      }
    } catch {
      if (!res.writableEnded) {
        res.statusCode = 500;
        res.end();
      }
      return;
    }

    next();
  };
}

function webLibraryPlugin(): Plugin {
  return {
    name: 'anime-local-web-library',
    configureServer(server) {
      server.middlewares.use(createLibraryMiddleware());
      const roots = resolveRoots();
      if (roots.length === 0) {
        server.config.logger.warn(
          '[anime-local] No se encontró ninguna carpeta de biblioteca para la web.',
        );
      } else {
        for (const root of roots) {
          server.config.logger.info(`[anime-local] Biblioteca web: ${root.folder}`);
        }
      }
    },
    configurePreviewServer(server) {
      server.middlewares.use(createLibraryMiddleware());
    },
  };
}

export default defineConfig({
  plugins: [react(), webLibraryPlugin()],
});
