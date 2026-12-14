import { useCallback, useEffect, useRef, useState } from 'react';
import type { ProgressEntry } from '../types';
import { baseName } from '../lib/files';
import { fileKey } from '../lib/storage';
import { createSubtitleUrl } from '../lib/subtitles';
import {
  AnimePlayer,
  isNative,
  nativeIdOf,
  type NativeFinished,
  type PluginListenerHandle,
} from '../lib/native';
import { useObjectUrl } from '../hooks/useObjectUrl';

interface PlayerProps {
  file: File;
  videos: File[];
  subtitle?: File;
  getSubtitle?: (file: File) => File | undefined;
  seriesName: string;
  index: number;
  total: number;
  isMovie: boolean;
  speed: number;
  autoNext: boolean;
  getProgress: (file: File) => ProgressEntry;
  saveProgress: (file: File, time: number, duration: number) => void;
  recordDuration: (file: File, duration: number) => void;
  onEnded: () => void;
  onPlayingChange: (playing: boolean) => void;
  onNativeFinished?: (data: NativeFinished) => void;
  onPrev: () => void;
  onNext: () => void;
}

interface LiveSnapshot {
  key: string;
  time: number;
  duration: number;
}

export function Player({
  file,
  videos,
  subtitle,
  getSubtitle,
  seriesName,
  index,
  total,
  isMovie,
  speed,
  autoNext,
  getProgress,
  saveProgress,
  recordDuration,
  onEnded,
  onPlayingChange,
  onNativeFinished,
  onPrev,
  onNext,
}: PlayerProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const liveRef = useRef<LiveSnapshot | null>(null);
  const saveProgressRef = useRef(saveProgress);
  const onNativeFinishedRef = useRef(onNativeFinished);
  const lastFinishedAtRef = useRef(0);
  const [error, setError] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [subSource, setSubSource] = useState<{ file: File; url: string } | null>(
    null,
  );
  const [launchToken, setLaunchToken] = useState(0);
  const videoUrl = useObjectUrl(file);
  const subtitleUrl =
    subSource && subSource.file === subtitle ? subSource.url : null;
  const currentKey = fileKey(file);
  const nativeEnabled = isNative && !!nativeIdOf(file);

  useEffect(() => {
    saveProgressRef.current = saveProgress;
  }, [saveProgress]);

  useEffect(() => {
    onNativeFinishedRef.current = onNativeFinished;
  }, [onNativeFinished]);

  const persistNow = useCallback(() => {
    const video = videoRef.current;
    const snapshot = liveRef.current;
    if (!video || !snapshot || snapshot.key !== currentKey || snapshot.duration <= 0) {
      return;
    }
    const time = Number.isFinite(video.currentTime) ? video.currentTime : snapshot.time;
    saveProgress(file, time, snapshot.duration);
  }, [currentKey, file, saveProgress]);

  useEffect(() => {
    setError(false);
    setErrorMessage('');
    liveRef.current = null;
    return () => {
      const snapshot = liveRef.current;
      if (
        snapshot &&
        snapshot.key === fileKey(file) &&
        snapshot.duration > 0
      ) {
        saveProgressRef.current(file, snapshot.time, snapshot.duration);
      }
    };
  }, [file]);

  useEffect(() => {
    if (isNative) return;
    const interval = window.setInterval(() => {
      const video = videoRef.current;
      const snapshot = liveRef.current;
      if (!video || video.paused || !snapshot || snapshot.key !== currentKey) return;
      saveProgress(file, video.currentTime, snapshot.duration);
    }, 5000);
    return () => window.clearInterval(interval);
  }, [currentKey, file, saveProgress]);

  useEffect(() => {
    if (isNative) return;
    const save = () => persistNow();
    const onVisibility = () => {
      if (document.hidden) save();
    };
    window.addEventListener('beforeunload', save);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('beforeunload', save);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [persistNow]);

  useEffect(() => {
    if (isNative) return;
    if (!subtitle) {
      setSubSource(null);
      return;
    }
    let cancelled = false;
    let createdUrl: string | null = null;
    createSubtitleUrl(subtitle).then((url) => {
      if (cancelled) {
        if (url) URL.revokeObjectURL(url);
        return;
      }
      if (!url) {
        setSubSource(null);
        return;
      }
      createdUrl = url;
      setSubSource({ file: subtitle, url });
    });
    return () => {
      cancelled = true;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [subtitle]);

  useEffect(() => {
    if (isNative) return;
    const video = videoRef.current;
    if (!video) return;
    video.playbackRate = speed;
  }, [speed, videoUrl]);

  useEffect(() => {
    if (isNative) return;
    if (!videoUrl) return;
    const video = videoRef.current;
    if (!video) return;
    video.load();
  }, [videoUrl]);

  useEffect(() => {
    if (isNative) return;
    if (!subtitleUrl) return;
    const video = videoRef.current;
    if (!video) return;
    const show = () => {
      Array.from(video.textTracks).forEach((track) => {
        track.mode = 'showing';
      });
    };
    const timer = window.setTimeout(show, 100);
    video.addEventListener('loadedmetadata', show);
    return () => {
      window.clearTimeout(timer);
      video.removeEventListener('loadedmetadata', show);
    };
  }, [subtitleUrl, videoUrl]);

  useEffect(() => {
    if (isNative) return;
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'SELECT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }
      const video = videoRef.current;
      if (!video) return;

      if (event.code === 'Space') {
        event.preventDefault();
        if (video.paused) void video.play().catch(() => undefined);
        else video.pause();
      } else if (event.code === 'ArrowRight') {
        event.preventDefault();
        video.currentTime = Math.min(video.duration || Infinity, video.currentTime + 5);
      } else if (event.code === 'ArrowLeft') {
        event.preventDefault();
        video.currentTime = Math.max(0, video.currentTime - 5);
      } else if (event.key.toLowerCase() === 'f') {
        event.preventDefault();
        if (document.fullscreenElement) {
          void document.exitFullscreen().catch(() => undefined);
        } else {
          void video.requestFullscreen().catch(() => undefined);
        }
      } else if (event.key.toLowerCase() === 'n') {
        event.preventDefault();
        onNext();
      } else if (event.key.toLowerCase() === 'p') {
        event.preventDefault();
        onPrev();
      }
    };

    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [onNext, onPrev]);

  const handleNativeFinished = useCallback(
    (data: NativeFinished) => {
      if (data.at && data.at === lastFinishedAtRef.current) return;
      if (data.at) lastFinishedAtRef.current = data.at;
      if (data.reason === 'error') {
        setError(true);
        setErrorMessage(data.message || 'No se pudo reproducir este archivo.');
      }
      onPlayingChange(false);
      onNativeFinishedRef.current?.(data);
    },
    [onPlayingChange],
  );

  useEffect(() => {
    if (!nativeEnabled) return;
    let disposed = false;
    let handle: PluginListenerHandle | null = null;

    const items = videos
      .map((video) => {
        const sub = getSubtitle?.(video);
        return {
          id: nativeIdOf(video) ?? '',
          subtitleId: sub ? nativeIdOf(sub) : undefined,
        };
      })
      .filter((item) => !!item.id);

    const saved = getProgress(file);
    const resumeAt =
      saved.t > 5 && (!saved.d || saved.t < saved.d - 20) ? saved.t : 0;
    setError(false);
    setErrorMessage('');
    onPlayingChange(true);

    AnimePlayer.play({
      items,
      startId: nativeIdOf(file) ?? '',
      startSeconds: resumeAt,
      speed,
      autoNext,
      title: seriesName,
    }).catch(() => {
      setError(true);
      setErrorMessage('No se pudo abrir el reproductor nativo.');
      onPlayingChange(false);
    });

    void AnimePlayer.addListener('finished', (data) => {
      if (!disposed) handleNativeFinished(data);
    }).then((listener) => {
      if (disposed) void listener.remove();
      else handle = listener;
    });

    const poll = () => {
      if (disposed || document.hidden) return;
      void AnimePlayer.consumeFinished()
        .then((result) => {
          if (!disposed && result?.finished) handleNativeFinished(result.finished);
        })
        .catch(() => undefined);
    };
    document.addEventListener('visibilitychange', poll);
    window.addEventListener('focus', poll);

    return () => {
      disposed = true;
      document.removeEventListener('visibilitychange', poll);
      window.removeEventListener('focus', poll);
      if (handle) void handle.remove();
      void AnimePlayer.stop().catch(() => undefined);
    };
    // Solo se relanza al cambiar de archivo o al pedir "Abrir de nuevo".
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file, launchToken, nativeEnabled]);

  const handleLoadedMetadata = () => {
    const video = videoRef.current;
    if (!video) return;
    video.playbackRate = speed;

    if (Number.isFinite(video.duration) && video.duration > 0) {
      recordDuration(file, video.duration);
      const saved = getProgress(file);
      liveRef.current = {
        key: currentKey,
        time: 0,
        duration: video.duration,
      };
      if (saved.t > 5 && saved.t < video.duration - 20) {
        video.currentTime = saved.t;
        liveRef.current.time = saved.t;
      }
    }

    void video.play().catch(() => undefined);
  };

  const handleTimeUpdate = () => {
    const video = videoRef.current;
    if (!video) return;
    if (Number.isFinite(video.duration) && video.duration > 0) {
      liveRef.current = {
        key: currentKey,
        time: video.currentTime,
        duration: video.duration,
      };
    }
  };

  const handleEnded = () => {
    const video = videoRef.current;
    const snapshot = liveRef.current;
    const duration =
      snapshot && snapshot.duration > 0
        ? snapshot.duration
        : video && Number.isFinite(video.duration)
          ? video.duration
          : 0;
    if (duration > 0) {
      const time = video && Number.isFinite(video.currentTime) ? video.currentTime : duration;
      saveProgress(file, time, duration);
    }
    liveRef.current = null;
    onPlayingChange(false);
    onEnded();
  };

  const label = isMovie ? 'Película' : 'Reproduciendo';

  return (
    <div className="player-shell">
      <div className="video-area">
        {isNative ? (
          <div className="player-loading">
            {nativeEnabled
              ? 'Reproduciendo en el reproductor nativo…'
              : 'Abriendo reproductor…'}
            <button
              className="btn ghost"
              type="button"
              onClick={() => setLaunchToken((value) => value + 1)}
            >
              Abrir de nuevo
            </button>
          </div>
        ) : videoUrl ? (
          <video
            ref={videoRef}
            src={videoUrl}
            controls
            playsInline
            preload="metadata"
            onLoadedMetadata={handleLoadedMetadata}
            onTimeUpdate={handleTimeUpdate}
            onPlay={() => onPlayingChange(true)}
            onPlaying={() => onPlayingChange(true)}
            onPause={() => {
              persistNow();
              onPlayingChange(false);
            }}
            onEnded={handleEnded}
            onError={() => {
              setError(true);
              onPlayingChange(false);
            }}
          >
            {subtitleUrl && (
              <track
                key={subtitleUrl}
                kind="subtitles"
                label="Subtítulos"
                srcLang="es"
                src={subtitleUrl}
                default
                ref={(element) => {
                  if (element) element.track.mode = 'showing';
                }}
              />
            )}
          </video>
        ) : (
          <div className="player-loading">Cargando video…</div>
        )}

        {error && (
          <div className="player-error">
            <b>No se pudo reproducir este archivo</b>
            <span>
              {errorMessage ||
                'El códec no es compatible. Convierte el archivo a MP4 con H.264/AAC usando FFmpeg o HandBrake.'}
            </span>
            {!errorMessage && (
              <code>ffmpeg -i entrada.mkv -c:v libx264 -c:a aac salida.mp4</code>
            )}
          </div>
        )}
      </div>

      <div className="now-bar">
        <span className="live-badge" title="Reproduciendo">
          <span className="live-dot" />
        </span>
        <span className="now-text">
          {label}: {baseName(file.name)} ({index + 1}/{total}) · {seriesName}
        </span>
      </div>
    </div>
  );
}
