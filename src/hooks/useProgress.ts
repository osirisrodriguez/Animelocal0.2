import { useCallback, useMemo, useState } from 'react';
import type { ProgressEntry } from '../types';
import {
  getProgress as readProgress,
  getRecentKeys,
  markPlayed as markPlayedInStorage,
  saveDuration as saveDurationInStorage,
  saveProgress as saveProgressInStorage,
} from '../lib/storage';

export interface ProgressApi {
  revision: number;
  recentKeys: string[];
  getProgress: (file: File) => ProgressEntry;
  saveProgress: (file: File, time: number, duration: number) => void;
  saveDuration: (file: File, duration: number) => void;
  markPlayed: (file: File) => void;
  refresh: () => void;
}

export function useProgress(): ProgressApi {
  const [revision, setRevision] = useState(0);

  const refresh = useCallback(() => {
    setRevision((value) => value + 1);
  }, []);

  const saveProgress = useCallback(
    (file: File, time: number, duration: number) => {
      saveProgressInStorage(file, time, duration);
      refresh();
    },
    [refresh],
  );

  const saveDuration = useCallback(
    (file: File, duration: number) => {
      saveDurationInStorage(file, duration);
      refresh();
    },
    [refresh],
  );

  const markPlayed = useCallback(
    (file: File) => {
      markPlayedInStorage(file);
      refresh();
    },
    [refresh],
  );

  const getProgress = useCallback((file: File) => readProgress(file), []);

  const recentKeys = useMemo(() => getRecentKeys(), [revision]);

  return {
    revision,
    recentKeys,
    getProgress,
    saveProgress,
    saveDuration,
    markPlayed,
    refresh,
  };
}
