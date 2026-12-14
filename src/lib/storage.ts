import type { GenresMap, ProgressEntry } from '../types';

const PREFIX = 'al:';
const PROGRESS_PREFIX = `${PREFIX}p:`;
const INDEX_KEY = `${PREFIX}progressIndex`;
const TTL = 365 * 24 * 60 * 60 * 1000;
const MAX_PROGRESS_KEYS = 2000;

function readJson<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw === null ? null : (JSON.parse(raw) as T);
  } catch {
    return null;
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // localStorage puede estar lleno o bloqueado; la app sigue funcionando en memoria.
  }
}

function remove(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    // ignore
  }
}

export function fileKey(file: File): string {
  return `${file.webkitRelativePath || file.name}|${file.size}`;
}

export function legacyFileKey(file: File): string {
  return `${file.name}|${file.size}`;
}

export function readProgressByKey(key: string): ProgressEntry {
  const value = readJson<ProgressEntry>(`${PROGRESS_PREFIX}${key}`);
  if (!value || typeof value !== 'object') return { t: 0, d: 0 };
  const t = Number(value.t);
  const d = Number(value.d);
  return {
    t: Number.isFinite(t) && t > 0 ? t : 0,
    d: Number.isFinite(d) && d > 0 ? d : 0,
  };
}

export function getProgress(file: File): ProgressEntry {
  return readProgressByKey(fileKey(file));
}

export function getDurationForKey(key: string): number {
  return readProgressByKey(key).d;
}

function touchIndex(key: string, force: boolean): void {
  const index = readJson<Record<string, number>>(INDEX_KEY);
  const map = index && typeof index === 'object' ? index : {};
  if (!force && map[key]) return;
  map[key] = Date.now();
  writeJson(INDEX_KEY, map);
}

export function writeProgressByKey(key: string, entry: ProgressEntry): void {
  writeJson(`${PROGRESS_PREFIX}${key}`, entry);
  touchIndex(key, true);
}

export function saveProgress(file: File, time: number, duration: number): void {
  const t = Number.isFinite(time) && time > 0 ? time : 0;
  const d = Number.isFinite(duration) && duration > 0 ? duration : 0;
  writeProgressByKey(fileKey(file), { t, d });
}

export function saveDuration(file: File, duration: number): void {
  if (!Number.isFinite(duration) || duration <= 0) return;
  const key = fileKey(file);
  const current = readProgressByKey(key);
  writeProgressByKey(key, { t: current.t, d: duration });
}

export function migrateLegacyProgress(file: File): void {
  const nextKey = fileKey(file);
  const oldKey = legacyFileKey(file);
  if (nextKey !== oldKey) {
    const current = readJson<ProgressEntry>(`${PROGRESS_PREFIX}${nextKey}`);
    const legacy = readJson<ProgressEntry>(`${PROGRESS_PREFIX}${oldKey}`);
    if (!current && legacy) {
      writeJson(`${PROGRESS_PREFIX}${nextKey}`, legacy);
      remove(`${PROGRESS_PREFIX}${oldKey}`);
      const index = readJson<Record<string, number>>(INDEX_KEY);
      if (index && typeof index === 'object') {
        delete index[oldKey];
        writeJson(INDEX_KEY, index);
      }
    }
  }
  if (readJson<ProgressEntry>(`${PROGRESS_PREFIX}${nextKey}`)) {
    touchIndex(nextKey, false);
  }
}

export function purgeProgress(): void {
  try {
    const index = readJson<Record<string, number>>(INDEX_KEY);
    if (!index || typeof index !== 'object') return;
    const now = Date.now();
    const keep: Array<[string, number]> = [];

    for (const key of Object.keys(index)) {
      if (localStorage.getItem(`${PROGRESS_PREFIX}${key}`) === null) continue;
      const updated = Number(index[key]);
      if (!Number.isFinite(updated) || now - updated > TTL) {
        remove(`${PROGRESS_PREFIX}${key}`);
        continue;
      }
      keep.push([key, updated]);
    }

    keep.sort((a, b) => b[1] - a[1]);
    const kept = keep.slice(0, MAX_PROGRESS_KEYS);
    keep.slice(MAX_PROGRESS_KEYS).forEach(([key]) => {
      remove(`${PROGRESS_PREFIX}${key}`);
    });
    writeJson(INDEX_KEY, Object.fromEntries(kept));
  } catch {
    // ignore
  }
}

export function getRecentKeys(): string[] {
  const value = readJson<unknown>(`${PREFIX}recent`);
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
}

export function getLastKey(): string | null {
  const value = readJson<unknown>(`${PREFIX}last`);
  return typeof value === 'string' ? value : null;
}

export function markPlayed(file: File): void {
  const key = fileKey(file);
  const recent = getRecentKeys().filter((item) => item !== key);
  recent.unshift(key);
  writeJson(`${PREFIX}recent`, recent.slice(0, 12));
  writeJson(`${PREFIX}last`, key);
}

export function getHiddenSeries(): string[] {
  const value = readJson<unknown>(`${PREFIX}hiddenSeries`);
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
}

export function setHiddenSeries(names: string[]): void {
  writeJson(`${PREFIX}hiddenSeries`, names);
}

export function getGenresMap(): GenresMap {
  const value = readJson<unknown>(`${PREFIX}genres`);
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const result: GenresMap = {};
  for (const [name, genres] of Object.entries(value as Record<string, unknown>)) {
    if (Array.isArray(genres)) {
      const clean = genres.filter((g): g is string => typeof g === 'string');
      if (clean.length) result[name] = clean;
    }
  }
  return result;
}

export function setGenresFor(name: string, genres: string[]): void {
  const map = getGenresMap();
  if (genres.length) map[name] = genres;
  else delete map[name];
  writeJson(`${PREFIX}genres`, map);
}
