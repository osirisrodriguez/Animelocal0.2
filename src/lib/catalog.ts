import type { Catalog, ContinueItem, SeriesGroup } from '../types';
import { fileKey, getProgress } from './storage';
import { pctOf } from './format';

export function findVideoByKey(
  catalog: Catalog,
  key: string,
): { series: string; group: SeriesGroup; index: number; file: File } | null {
  for (const [series, group] of Object.entries(catalog)) {
    const index = group.videos.findIndex((file) => fileKey(file) === key);
    if (index !== -1) {
      return { series, group, index, file: group.videos[index] };
    }
  }
  return null;
}

export function buildContinueItems(
  catalog: Catalog,
  recentKeys: string[],
  durations: Record<string, number>,
): ContinueItem[] {
  const seenSeries = new Set<string>();
  const items: ContinueItem[] = [];

  for (const recentKey of recentKeys) {
    const found = findVideoByKey(catalog, recentKey);
    if (!found || seenSeries.has(found.series)) continue;

    let index = found.index;
    let file = found.file;
    let progress = getProgress(file);
    let duration = progress.d || durations[fileKey(file)] || 0;
    let pct = pctOf(progress.t, duration);
    let rolled = false;

    if (pct >= 95 && index + 1 < found.group.videos.length) {
      index += 1;
      file = found.group.videos[index];
      progress = getProgress(file);
      duration = progress.d || durations[fileKey(file)] || 0;
      pct = pctOf(progress.t, duration);
      rolled = true;
    }

    if (pct >= 95) continue;
    if (!progress.t && !rolled) continue;

    seenSeries.add(found.series);
    items.push({
      series: found.series,
      group: found.group,
      index,
      file,
      progress,
      duration,
      pct,
      rolled,
    });

    if (items.length >= 6) break;
  }

  return items;
}
