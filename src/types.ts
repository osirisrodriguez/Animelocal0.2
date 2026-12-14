export interface ProgressEntry {
  t: number;
  d: number;
}

export interface SeriesGroup {
  name: string;
  videos: File[];
  subtitles: Record<string, File>;
  images: Record<string, File>;
  cover: File | null;
  background: File | null;
  isMovie: boolean;
  isChristmas: boolean;
}

export type Catalog = Record<string, SeriesGroup>;
export type GenresMap = Record<string, string[]>;

export interface PlaybackState {
  series: string;
  index: number;
}

export interface ContinueItem {
  series: string;
  group: SeriesGroup;
  index: number;
  file: File;
  progress: ProgressEntry;
  duration: number;
  pct: number;
  rolled: boolean;
}
