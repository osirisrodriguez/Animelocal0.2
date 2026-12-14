import type { Catalog, SeriesGroup } from '../types';

export const VIDEO_EXT = /\.(mp4|mkv|webm|m4v|mov|avi|ogv)$/i;
export const SUBTITLE_EXT = /\.(srt|vtt)$/i;
export const IMAGE_EXT = /\.(jpg|jpeg|png|webp|gif)$/i;
const PREFERRED_VIDEO_EXT = /\.(mp4|m4v|webm|ogv)$/i;

const MOVIE_FOLDER_RE = /pel[ií]cul|pelicula|movie|film|cine|ghibli/i;
const CHRISTMAS_FOLDER_RE = /navide[nñ]|navidad|christmas|xmas|santa|noel/i;

export const GENRE_SUGGESTIONS = [
  'Acción',
  'Aventura',
  'Comedia',
  'Drama',
  'Fantasía',
  'Romance',
  'Ciencia ficción',
  'Misterio',
  'Terror',
  'Sobrenatural',
  'Slice of Life',
  'Deportes',
  'Mecha',
  'Isekai',
  'Shonen',
  'Seinen',
  'Recuentos de la vida',
];

export function baseName(name: string): string {
  return name.replace(/\.[^.]+$/, '');
}

export function naturalCompare(a: string, b: string): number {
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
}

function dedupeVideos(videos: File[]): File[] {
  const byBase = new Map<string, File>();
  for (const file of videos) {
    const key = baseName(file.name).toLowerCase();
    const existing = byBase.get(key);
    if (!existing) {
      byBase.set(key, file);
      continue;
    }
    if (!PREFERRED_VIDEO_EXT.test(existing.name) && PREFERRED_VIDEO_EXT.test(file.name)) {
      byBase.set(key, file);
    }
  }
  return [...byBase.values()];
}

export function seriesNameForFile(file: File): string {
  const relative = file.webkitRelativePath;
  if (!relative) return 'General';
  const parts = relative.replace(/\\/g, '/').split('/').filter(Boolean);
  if (parts.length >= 3) return parts[1] || parts[0];
  if (parts.length === 2) return parts[0] || 'General';
  return 'General';
}

export function isChristmasFolder(name: string): boolean {
  return CHRISTMAS_FOLDER_RE.test(name);
}

function looksLikeSeries(videos: File[]): boolean {
  if (videos.length < 2) return false;
  const names = videos.map((file) => baseName(file.name).toLowerCase()).sort();
  if (
    names.some((name) =>
      /(?:^|[\s._-])(?:ep?|cap(?:[ií]tulo)?|episodio|s\d{1,2}e\d{1,3}|t\d{1,2}e\d{1,3})\s*\.?\s*\d/i.test(
        name,
      ),
    )
  ) {
    return true;
  }
  const first = names[0];
  const last = names[names.length - 1];
  let offset = 0;
  while (offset < first.length && offset < last.length && first[offset] === last[offset]) {
    offset += 1;
  }
  return first.slice(0, offset).trim().length >= 6;
}

export function isMovieFolder(name: string, group: Pick<SeriesGroup, 'videos'>): boolean {
  if (MOVIE_FOLDER_RE.test(name)) return true;
  return !looksLikeSeries(group.videos);
}

export function buildCatalog(files: File[]): Catalog {
  const groups: Catalog = {};

  for (const file of files) {
    const name = seriesNameForFile(file);
    if (!groups[name]) {
      groups[name] = {
        name,
        videos: [],
        subtitles: {},
        images: {},
        cover: null,
        background: null,
        isMovie: false,
        isChristmas: isChristmasFolder(name),
      };
    }
    const group = groups[name];

    if (VIDEO_EXT.test(file.name)) {
      group.videos.push(file);
    } else if (SUBTITLE_EXT.test(file.name)) {
      group.subtitles[baseName(file.name).toLowerCase()] = file;
    } else if (IMAGE_EXT.test(file.name)) {
      const imageBase = baseName(file.name);
      const imageKey = imageBase.toLowerCase();
      group.images[imageKey] = file;
      if (imageKey.includes('fondovideo')) {
        if (!group.background) group.background = file;
      } else if (
        !group.cover &&
        (imageKey.includes('cover') ||
          imageKey.includes('poster') ||
          imageKey === name.toLowerCase())
      ) {
        group.cover = file;
      }
    }
  }

  for (const group of Object.values(groups)) {
    group.videos = dedupeVideos(group.videos);
    group.videos.sort((a, b) => naturalCompare(a.name, b.name));
    if (!group.cover) {
      const firstImage = Object.entries(group.images).find(
        ([imageKey]) => !imageKey.includes('fondovideo'),
      );
      if (firstImage) group.cover = firstImage[1];
    }
    group.isMovie = isMovieFolder(group.name, group);
  }

  return Object.fromEntries(
    Object.entries(groups)
      .filter(([, group]) => group.videos.length > 0)
      .sort(([a], [b]) => a.localeCompare(b, 'es', { numeric: true, sensitivity: 'base' })),
  );
}

export function findSubtitle(group: SeriesGroup, video: File): File | undefined {
  return group.subtitles[baseName(video.name).toLowerCase()];
}

export function findImageForName(group: SeriesGroup, name: string): File | undefined {
  return group.images[baseName(name).toLowerCase()];
}

export function parseEpisodeNumber(fullName: string, index: number): string {
  const name = fullName.toLowerCase();

  const seasonEpisode = name.match(/s(\d{1,2})[\s._-]*e(\d{1,3})/i);
  if (seasonEpisode) return `Ep. ${Number.parseInt(seasonEpisode[2], 10)}`;

  const explicit = name.match(
    /(?:^|[\s._-])(?:ep?|cap(?:[ií]tulo)?|episodio)[\s._-]*(\d{1,4})\b/i,
  );
  if (explicit) return `Ep. ${Number.parseInt(explicit[1], 10)}`;

  const dashed = name.match(/(?:^|[\s._-])[-–—]\s*(\d{1,4})(?=[\s._-]|$)/);
  if (dashed) return `Ep. ${Number.parseInt(dashed[1], 10)}`;

  const trailing = name.match(/(?:^|[\s._-])(\d{1,4})(?=[\s._-]|$)(?!\s*[pi]\b)/);
  if (trailing) return `Ep. ${Number.parseInt(trailing[1], 10)}`;

  return `Ep. ${index + 1}`;
}

interface FileSystemEntryLike {
  name: string;
  isFile: boolean;
  isDirectory: boolean;
}

interface FileSystemFileEntryLike extends FileSystemEntryLike {
  file: (success: (file: File) => void, error?: (error: unknown) => void) => void;
}

interface FileSystemDirectoryReaderLike {
  readEntries: (
    success: (entries: FileSystemEntryLike[]) => void,
    error?: (error: unknown) => void,
  ) => void;
}

interface FileSystemDirectoryEntryLike extends FileSystemEntryLike {
  createReader: () => FileSystemDirectoryReaderLike;
}

function fileFromEntry(entry: FileSystemFileEntryLike): Promise<File> {
  return new Promise((resolve, reject) => {
    entry.file(resolve, reject);
  });
}

function readAllEntries(entry: FileSystemDirectoryEntryLike): Promise<FileSystemEntryLike[]> {
  return new Promise((resolve, reject) => {
    const reader = entry.createReader();
    const all: FileSystemEntryLike[] = [];
    const readBatch = () => {
      reader.readEntries((entries) => {
        if (!entries.length) {
          resolve(all);
          return;
        }
        all.push(...entries);
        readBatch();
      }, reject);
    };
    readBatch();
  });
}

function withRelativePath(file: File, relativePath: string): File {
  const clone = new File([file], file.name, {
    type: file.type,
    lastModified: file.lastModified,
  });
  try {
    Object.defineProperty(clone, 'webkitRelativePath', {
      value: relativePath.replace(/\\/g, '/'),
      configurable: true,
      enumerable: true,
    });
  } catch {
    return file;
  }
  return clone;
}

async function walkEntry(
  entry: FileSystemEntryLike,
  parent: string,
  output: File[],
): Promise<void> {
  if (entry.isFile) {
    const file = await fileFromEntry(entry as FileSystemFileEntryLike);
    const path = parent ? `${parent}/${entry.name}` : entry.name;
    output.push(withRelativePath(file, path));
    return;
  }
  if (entry.isDirectory) {
    const nextParent = parent ? `${parent}/${entry.name}` : entry.name;
    const children = await readAllEntries(entry as FileSystemDirectoryEntryLike);
    for (const child of children) {
      await walkEntry(child, nextParent, output);
    }
  }
}

export async function filesFromDataTransfer(dataTransfer: DataTransfer): Promise<File[]> {
  const items = Array.from(dataTransfer.items ?? []);
  const entries: FileSystemEntryLike[] = [];
  for (const item of items) {
    const withEntry = item as unknown as {
      webkitGetAsEntry?: () => FileSystemEntryLike | null;
    };
    const entry = withEntry.webkitGetAsEntry ? withEntry.webkitGetAsEntry() : null;
    if (entry) entries.push(entry);
  }

  if (!entries.length) return Array.from(dataTransfer.files ?? []);

  const output: File[] = [];
  for (const entry of entries) {
    await walkEntry(entry, '', output);
  }
  return output.length ? output : Array.from(dataTransfer.files ?? []);
}
