import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Catalog, PlaybackState, SeriesGroup } from '../types';

export interface PlaybackApi {
  state: PlaybackState | null;
  group: SeriesGroup | null;
  file: File | null;
  play: (series: string, index: number) => void;
  stop: () => void;
  next: () => void;
  prev: () => void;
  canPrev: boolean;
  canNext: boolean;
}

export function usePlayback(
  catalog: Catalog,
  onPlayFile?: (file: File) => void,
): PlaybackApi {
  const [state, setState] = useState<PlaybackState | null>(null);
  const onPlayFileRef = useRef(onPlayFile);

  useEffect(() => {
    onPlayFileRef.current = onPlayFile;
  }, [onPlayFile]);

  useEffect(() => {
    setState(null);
  }, [catalog]);

  const play = useCallback(
    (series: string, index: number) => {
      const group = catalog[series];
      if (!group || index < 0 || index >= group.videos.length) return;
      setState({ series, index });
    },
    [catalog],
  );

  const stop = useCallback(() => setState(null), []);

  const next = useCallback(() => {
    setState((previous) => {
      if (!previous) return previous;
      const group = catalog[previous.series];
      if (!group) return null;
      const index = previous.index + 1;
      if (index >= group.videos.length) return previous;
      return { ...previous, index };
    });
  }, [catalog]);

  const prev = useCallback(() => {
    setState((previous) => {
      if (!previous) return previous;
      const index = previous.index - 1;
      if (index < 0) return previous;
      return { ...previous, index };
    });
  }, []);

  const group = state ? catalog[state.series] ?? null : null;
  const file = state && group ? group.videos[state.index] ?? null : null;

  useEffect(() => {
    if (file) onPlayFileRef.current?.(file);
  }, [file, state]);

  const canPrev = !!state && state.index > 0;
  const canNext = useMemo(
    () => !!state && !!group && state.index + 1 < group.videos.length,
    [state, group],
  );

  return { state, group, file, play, stop, next, prev, canPrev, canNext };
}
