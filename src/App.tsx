import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type ReactNode,
} from 'react';
import type { ContinueItem, GenresMap } from './types';
import { baseName, filesFromDataTransfer } from './lib/files';
import {
  AnimePlayer,
  filesFromNative,
  isNative,
  nativeIdOf,
  type NativeFinished,
  type NativeScanResult,
} from './lib/native';
import {
  getGenresMap,
  getHiddenSeries,
  setGenresFor,
  setHiddenSeries as storeHiddenSeries,
} from './lib/storage';
import { loadDefaultWebLibrary } from './lib/webLibrary';
import { buildContinueItems } from './lib/catalog';
import { useCatalog } from './hooks/useCatalog';
import { useDurations } from './hooks/useDurations';
import { useIdle } from './hooks/useIdle';
import { useIntro } from './hooks/useIntro';
import { usePlayback } from './hooks/usePlayback';
import { useProgress } from './hooks/useProgress';
import { Catalog } from './components/Catalog';
import { GenreModal } from './components/GenreModal';
import { Header } from './components/Header';
import { IdleScreen } from './components/IdleScreen';
import { Intro } from './components/Intro';
import { MovieGrid } from './components/MovieGrid';
import { SeriesView } from './components/SeriesView';

type ViewKind = 'catalog' | 'hidden' | 'series' | 'movies';

export default function App() {
  const progress = useProgress();
  const durations = useDurations(progress.saveDuration);
  const { catalog, loaded, loadFiles } = useCatalog();
  const playback = usePlayback(catalog, progress.markPlayed);
  const intro = useIntro();

  const [view, setView] = useState<ViewKind>('catalog');
  const [selectedSeries, setSelectedSeries] = useState<string | null>(null);
  const [hiddenSeries, setHiddenSeries] = useState<string[]>(() => getHiddenSeries());
  const [genresMap, setGenresMap] = useState<GenresMap>(() => getGenresMap());
  const [genreModalFor, setGenreModalFor] = useState<string | null>(null);
  const [speed, setSpeed] = useState(1);
  const [autoNext, setAutoNext] = useState(true);
  const [isPlaying, setIsPlaying] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [catalogVersion, setCatalogVersion] = useState(0);

  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const filesInputRef = useRef<HTMLInputElement | null>(null);
  const dragCounterRef = useRef(0);
  const nativeLoadedRef = useRef(false);
  const webLoadedRef = useRef(false);
  const webBaseFilesRef = useRef<File[]>([]);
  const webManualFilesRef = useRef<File[]>([]);
  const lastNativeAtRef = useRef(0);

  const selectedGroup = selectedSeries ? catalog[selectedSeries] ?? null : null;
  const activeGroup = playback.group ?? selectedGroup;
  const activeSeriesName = activeGroup?.name ?? null;

  const continueItems = useMemo(
    () => buildContinueItems(catalog, progress.recentKeys, durations.durations),
    [catalog, progress.recentKeys, durations.durations],
  );

  useEffect(() => {
    if (activeGroup) durations.prefetchDurations(activeGroup.videos);
  }, [activeGroup, durations.prefetchDurations]);

  useEffect(() => {
    if (continueItems.length) {
      durations.prefetchDurations(continueItems.map((item) => item.file));
    }
  }, [continueItems, durations.prefetchDurations]);

  const handleFiles = useCallback(
    (files: File[]) => {
      if (!files.length) return;
      loadFiles(files);
      durations.resetDurations();
      playback.stop();
      progress.refresh();
      setIsPlaying(false);
      setSelectedSeries(null);
      setView('catalog');
      setGenreModalFor(null);
      setCatalogVersion((value) => value + 1);
    },
    [durations, loadFiles, playback, progress],
  );

  const loadNativeResult = useCallback(
    (result: NativeScanResult | null | undefined) => {
      const files = filesFromNative(result);
      if (files.length) handleFiles(files);
    },
    [handleFiles],
  );

  const handleWebFiles = useCallback(
    (files: File[]) => {
      webManualFilesRef.current = files;
      const merged = [...webBaseFilesRef.current, ...files];
      handleFiles(merged.length > 0 ? merged : files);
    },
    [handleFiles],
  );

  const openFolder = useCallback(async () => {
    if (!isNative) {
      folderInputRef.current?.click();
      return;
    }
    try {
      const result = await AnimePlayer.pickFolder();
      loadNativeResult(result);
    } catch {
      // El usuario canceló el selector de carpetas.
    }
  }, [loadNativeResult]);

  const openFiles = useCallback(async () => {
    if (!isNative) {
      filesInputRef.current?.click();
      return;
    }
    try {
      const result = await AnimePlayer.pickFiles();
      loadNativeResult(result);
    } catch {
      // El usuario canceló el selector de archivos.
    }
  }, [loadNativeResult]);

  useEffect(() => {
    if (!isNative || nativeLoadedRef.current) return;
    nativeLoadedRef.current = true;
    let cancelled = false;
    AnimePlayer.loadLast()
      .then((result) => {
        if (!cancelled) loadNativeResult(result);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [loadNativeResult]);

  useEffect(() => {
    if (isNative || webLoadedRef.current) return;
    webLoadedRef.current = true;
    loadDefaultWebLibrary()
      .then((files) => {
        if (!files || files.length === 0) return;
        webBaseFilesRef.current = files;
        handleFiles([...files, ...webManualFilesRef.current]);
      })
      .catch(() => undefined);
  }, [handleFiles]);

  const handleNativeFinished = useCallback(
    (data: NativeFinished) => {
      if (data.at && data.at === lastNativeAtRef.current) return;
      if (data.at) lastNativeAtRef.current = data.at;

      const group = playback.group ?? selectedGroup;
      if (group) {
        for (const item of data.items) {
          const file = group.videos.find((video) => nativeIdOf(video) === item.id);
          if (!file) continue;
          if (item.duration > 0) {
            progress.saveProgress(file, item.position, item.duration);
            durations.recordDuration(file, item.duration);
          } else if (item.position > 0) {
            progress.saveProgress(file, item.position, 0);
          }
        }
        const finalFile = data.index >= 0 ? group.videos[data.index] ?? null : null;
        if (finalFile) progress.markPlayed(finalFile);
      }

      if (Number.isFinite(data.speed) && data.speed > 0) setSpeed(data.speed);

      if (data.reason !== 'error') {
        playback.stop();
        setIsPlaying(false);
      }
    },
    [playback, selectedGroup, progress, durations],
  );

  const onFolderInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    event.target.value = '';
    if (isNative) handleFiles(files);
    else handleWebFiles(files);
  };

  const onFilesInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    event.target.value = '';
    if (isNative) handleFiles(files);
    else handleWebFiles(files);
  };

  const setFolderInputRef = useCallback((element: HTMLInputElement | null) => {
    folderInputRef.current = element;
    if (element) {
      element.setAttribute('webkitdirectory', '');
      element.setAttribute('directory', '');
      element.multiple = true;
    }
  }, []);

  const openSeries = useCallback(
    (name: string) => {
      const group = catalog[name];
      if (!group) return;
      playback.stop();
      setIsPlaying(false);
      setSelectedSeries(name);
      setView(group.isMovie ? 'movies' : 'series');
    },
    [catalog, playback],
  );

  const playInSeries = useCallback(
    (name: string, index: number) => {
      const group = catalog[name];
      if (!group) return;
      setSelectedSeries(name);
      setView(group.isMovie ? 'movies' : 'series');
      playback.play(name, index);
    },
    [catalog, playback],
  );

  const handleContinue = useCallback(
    (item: ContinueItem) => {
      setSelectedSeries(item.series);
      setView(item.group.isMovie ? 'movies' : 'series');
      playback.play(item.series, item.index);
    },
    [playback],
  );

  const handleBack = useCallback(() => {
    if (playback.state) {
      const group = playback.group;
      const seriesName = playback.state.series;
      playback.stop();
      setIsPlaying(false);
      setSelectedSeries(seriesName);
      setView(group?.isMovie ? 'movies' : 'series');
      return;
    }
    setView('catalog');
    setSelectedSeries(null);
  }, [playback]);

  const handleLogo = useCallback(() => {
    if (!loaded) return;
    playback.stop();
    setIsPlaying(false);
    setSelectedSeries(null);
    setView((current) => (current === 'hidden' ? 'catalog' : 'hidden'));
  }, [loaded, playback]);

  const toggleHidden = useCallback(
    (name: string) => {
      const next = hiddenSeries.includes(name)
        ? hiddenSeries.filter((item) => item !== name)
        : [...hiddenSeries, name];
      setHiddenSeries(next);
      storeHiddenSeries(next);
    },
    [hiddenSeries],
  );

  const saveGenres = useCallback((name: string, genres: string[]) => {
    setGenresMap((previous) => {
      const next = { ...previous };
      if (genres.length) next[name] = genres;
      else delete next[name];
      return next;
    });
    setGenresFor(name, genres);
    setGenreModalFor(null);
  }, []);

  const removeGenre = useCallback(
    (name: string, genre: string) => {
      const next = (genresMap[name] ?? []).filter((item) => item !== genre);
      setGenresMap((previous) => {
        const copy = { ...previous };
        if (next.length) copy[name] = next;
        else delete copy[name];
        return copy;
      });
      setGenresFor(name, next);
    },
    [genresMap],
  );

  const handleEnded = useCallback(() => {
    if (!autoNext) return;
    playback.next();
  }, [autoNext, playback]);

  const handlePlayingChange = useCallback((value: boolean) => {
    setIsPlaying(value);
  }, []);

  const playingFile = playback.file;
  const playingSeries = playback.state?.series ?? null;

  useEffect(() => {
    const updateTitle = () => {
      if (playingFile) {
        const episode = baseName(playingFile.name);
        document.title = document.hidden
          ? episode
          : `${episode} · ${playingSeries ?? 'Anime Local'} · Anime Local`;
      } else if (activeSeriesName) {
        document.title = `${activeSeriesName} · Anime Local`;
      } else {
        document.title = 'Anime Local';
      }
    };
    updateTitle();
    document.addEventListener('visibilitychange', updateTitle);
    return () => document.removeEventListener('visibilitychange', updateTitle);
  }, [playingFile, playingSeries, activeSeriesName]);

  useEffect(() => {
    if (!genreModalFor) return;
    if (!catalog[genreModalFor]) setGenreModalFor(null);
  }, [catalog, genreModalFor]);

  const onDragEnter = (event: DragEvent<HTMLDivElement>) => {
    const hasFiles = Array.from(event.dataTransfer.types).includes('Files');
    if (!hasFiles) return;
    event.preventDefault();
    dragCounterRef.current += 1;
    setDragging(true);
  };

  const onDragOver = (event: DragEvent<HTMLDivElement>) => {
    if (!Array.from(event.dataTransfer.types).includes('Files')) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
  };

  const onDragLeave = (event: DragEvent<HTMLDivElement>) => {
    if (!Array.from(event.dataTransfer.types).includes('Files')) return;
    event.preventDefault();
    dragCounterRef.current = Math.max(0, dragCounterRef.current - 1);
    if (dragCounterRef.current === 0) setDragging(false);
  };

  const onDrop = async (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    dragCounterRef.current = 0;
    setDragging(false);
    const files = await filesFromDataTransfer(event.dataTransfer);
    handleFiles(files);
  };

  const idleEnabled = !intro.visible && !isPlaying && !genreModalFor;
  const idle = useIdle(idleEnabled);

  const showLibraryActions = !playback.state && (view === 'catalog' || view === 'hidden');
  const showBack = playback.state !== null || view !== 'catalog';
  const showPlaybackControls =
    !!activeGroup && (view === 'series' || playback.state !== null);
  const genres = activeSeriesName ? genresMap[activeSeriesName] ?? [] : [];

  const appClassName = [
    'app',
    activeGroup?.isChristmas ? 'christmas-theme' : '',
    isPlaying ? 'video-playing' : '',
    !loaded ? 'start-screen' : '',
  ]
    .filter(Boolean)
    .join(' ');

  let content: ReactNode;

  if (playback.state && playback.file && activeGroup) {
    content = (
      <SeriesView
        group={activeGroup}
        genres={genres}
        playingIndex={playback.state.index}
        durations={durations.durations}
        speed={speed}
        autoNext={autoNext}
        getProgress={progress.getProgress}
        saveProgress={progress.saveProgress}
        recordDuration={durations.recordDuration}
        onPlay={(index) => playInSeries(activeGroup.name, index)}
        onPrev={playback.prev}
        onNext={playback.next}
        onEnded={handleEnded}
        onPlayingChange={handlePlayingChange}
        onNativeFinished={handleNativeFinished}
        onAddGenre={() => setGenreModalFor(activeGroup.name)}
        onRemoveGenre={(genre) => removeGenre(activeGroup.name, genre)}
      />
    );
  } else if (view === 'series' && selectedGroup) {
    content = (
      <SeriesView
        group={selectedGroup}
        genres={genres}
        playingIndex={null}
        durations={durations.durations}
        speed={speed}
        autoNext={autoNext}
        getProgress={progress.getProgress}
        saveProgress={progress.saveProgress}
        recordDuration={durations.recordDuration}
        onPlay={(index) => playInSeries(selectedGroup.name, index)}
        onPrev={playback.prev}
        onNext={playback.next}
        onEnded={handleEnded}
        onPlayingChange={handlePlayingChange}
        onNativeFinished={handleNativeFinished}
        onAddGenre={() => setGenreModalFor(selectedGroup.name)}
        onRemoveGenre={(genre) => removeGenre(selectedGroup.name, genre)}
      />
    );
  } else if (view === 'movies' && selectedGroup) {
    content = (
      <MovieGrid
        group={selectedGroup}
        genres={genres}
        durations={durations.durations}
        getProgress={progress.getProgress}
        onPlay={(index) => playback.play(selectedGroup.name, index)}
        onAddGenre={() => setGenreModalFor(selectedGroup.name)}
        onRemoveGenre={(genre) => removeGenre(selectedGroup.name, genre)}
      />
    );
  } else {
    content = (
      <Catalog
        key={catalogVersion}
        loaded={loaded}
        catalog={catalog}
        continueItems={continueItems}
        hiddenSeries={hiddenSeries}
        hiddenOnly={view === 'hidden'}
        onOpenFolder={() => {
          void openFolder();
        }}
        onOpenFiles={() => {
          void openFiles();
        }}
        onOpenSeries={openSeries}
        onContinue={handleContinue}
        onToggleHidden={toggleHidden}
        onExitHidden={() => setView('catalog')}
      />
    );
  }

  return (
    <div
      className={appClassName}
      onDragEnter={onDragEnter}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={(event) => {
        void onDrop(event);
      }}
    >
      <input
        ref={setFolderInputRef}
        type="file"
        multiple
        hidden
        onChange={onFolderInputChange}
      />
      <input
        ref={filesInputRef}
        type="file"
        multiple
        hidden
        accept="video/*,image/*,.mkv,.srt,.vtt"
        onChange={onFilesInputChange}
      />

      <Header
        showLibraryActions={showLibraryActions}
        showBack={showBack}
        showPlaybackControls={showPlaybackControls}
        canPrev={playback.canPrev}
        canNext={playback.canNext}
        speed={speed}
        autoNext={autoNext}
        onLogo={handleLogo}
        onOpenFolder={() => {
          void openFolder();
        }}
        onOpenFiles={() => {
          void openFiles();
        }}
        onBack={handleBack}
        onPrev={playback.prev}
        onNext={playback.next}
        onSpeedChange={setSpeed}
        onAutoNextChange={setAutoNext}
      />

      <main className="main-area">{content}</main>

      {genreModalFor && (
        <GenreModal
          seriesName={genreModalFor}
          initialGenres={genresMap[genreModalFor] ?? []}
          onClose={() => setGenreModalFor(null)}
          onSave={(nextGenres) => saveGenres(genreModalFor, nextGenres)}
        />
      )}

      {intro.visible && (
        <Intro closing={intro.closing} hint={intro.hint} onSkip={intro.skip} />
      )}
      {idle.visible && <IdleScreen closing={idle.closing} />}

      {dragging && (
        <div className="drop-overlay">
          <div className="drop-card">
            <b>Suelta tus archivos</b>
            <span>Videos, subtítulos e imágenes · nada sale de tu equipo</span>
          </div>
        </div>
      )}
    </div>
  );
}
