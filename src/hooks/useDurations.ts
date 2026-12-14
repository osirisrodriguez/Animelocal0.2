import { useCallback, useEffect, useRef, useState } from 'react';
import { fileKey, getProgress } from '../lib/storage';
import { AnimePlayer, isNative, mediaUrl, nativeIdOf, revokeMediaUrl } from '../lib/native';

const MAX_CONCURRENT = 4;
const PROBE_TIMEOUT = 15_000;

export interface DurationsApi {
  durations: Record<string, number>;
  prefetchDurations: (files: File[]) => void;
  recordDuration: (file: File, duration: number) => void;
  resetDurations: () => void;
}

export function useDurations(onDuration: (file: File, duration: number) => void): DurationsApi {
  const [durations, setDurations] = useState<Record<string, number>>({});
  const durationsRef = useRef(new Map<string, number>());
  const requestedRef = useRef(new Set<string>());
  const queueRef = useRef<File[]>([]);
  const loadingRef = useRef(0);
  const generationRef = useRef(0);
  const mountedRef = useRef(true);
  const onDurationRef = useRef(onDuration);
  const pumpRef = useRef<() => void>(() => undefined);

  useEffect(() => {
    onDurationRef.current = onDuration;
  }, [onDuration]);

  const pump = useCallback(() => {
    while (loadingRef.current < MAX_CONCURRENT && queueRef.current.length > 0) {
      const file = queueRef.current.shift();
      if (!file) break;
      loadingRef.current += 1;

      const key = fileKey(file);
      const generation = generationRef.current;
      const url = mediaUrl(file);
      if (!url) {
        loadingRef.current = Math.max(0, loadingRef.current - 1);
        continue;
      }
      const probe = document.createElement('video');
      probe.preload = 'metadata';
      probe.muted = true;
      probe.style.display = 'none';

      let done = false;
      let timer = 0;

      const finish = (duration: number) => {
        if (done) return;
        done = true;
        window.clearTimeout(timer);
        probe.removeAttribute('src');
        probe.load();
        probe.remove();
        revokeMediaUrl(url);
        loadingRef.current = Math.max(0, loadingRef.current - 1);

        if (mountedRef.current && generation === generationRef.current) {
          const safeDuration =
            Number.isFinite(duration) && duration > 0 ? duration : 0;
          durationsRef.current.set(key, safeDuration);
          setDurations((prev) =>
            prev[key] === safeDuration ? prev : { ...prev, [key]: safeDuration },
          );
          if (safeDuration > 0) onDurationRef.current(file, safeDuration);
        }

        pumpRef.current();
      };

      timer = window.setTimeout(() => finish(0), PROBE_TIMEOUT);
      probe.onloadedmetadata = () => finish(probe.duration);
      probe.onerror = () => finish(0);
      probe.src = url;
      document.body.appendChild(probe);
      probe.load();
    }
  }, []);

  useEffect(() => {
    pumpRef.current = pump;
  }, [pump]);

  const prefetchDurations = useCallback((files: File[]) => {
    if (isNative) {
      const generation = generationRef.current;
      const targets: File[] = [];
      for (const file of files) {
        const key = fileKey(file);
        const saved = getProgress(file);
        if (
          saved.d > 0 ||
          durationsRef.current.has(key) ||
          requestedRef.current.has(key) ||
          !nativeIdOf(file)
        ) {
          continue;
        }
        requestedRef.current.add(key);
        targets.push(file);
      }
      if (!targets.length) return;

      const ids = targets
        .map((file) => nativeIdOf(file))
        .filter((id): id is string => !!id);
      void AnimePlayer.getDurations({ ids })
        .then((result) => {
          if (!mountedRef.current || generation !== generationRef.current) return;
          const map = result?.durations ?? {};
          for (const file of targets) {
            const id = nativeIdOf(file);
            const key = fileKey(file);
            const raw = id ? Number(map[id]) : 0;
            const duration = Number.isFinite(raw) && raw > 0 ? raw : 0;
            durationsRef.current.set(key, duration);
            setDurations((prev) =>
              prev[key] === duration ? prev : { ...prev, [key]: duration },
            );
            if (duration > 0) onDurationRef.current(file, duration);
          }
        })
        .catch(() => undefined);
      return;
    }

    for (const file of files) {
      const key = fileKey(file);
      const saved = getProgress(file);
      if (
        saved.d > 0 ||
        durationsRef.current.has(key) ||
        requestedRef.current.has(key)
      ) {
        continue;
      }
      requestedRef.current.add(key);
      queueRef.current.push(file);
    }
    pumpRef.current();
  }, []);

  const recordDuration = useCallback((file: File, duration: number) => {
    if (!Number.isFinite(duration) || duration <= 0) return;
    const key = fileKey(file);
    const previous = durationsRef.current.get(key);
    durationsRef.current.set(key, duration);
    if (previous !== duration) {
      setDurations((prev) => ({ ...prev, [key]: duration }));
    }
    onDurationRef.current(file, duration);
  }, []);

  const resetDurations = useCallback(() => {
    generationRef.current += 1;
    queueRef.current = [];
    requestedRef.current.clear();
    durationsRef.current.clear();
    setDurations({});
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      generationRef.current += 1;
      queueRef.current = [];
    };
  }, []);

  return { durations, prefetchDurations, recordDuration, resetDurations };
}
