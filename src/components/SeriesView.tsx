import type { ProgressEntry, SeriesGroup } from '../types';
import type { NativeFinished } from '../lib/native';
import { findSubtitle } from '../lib/files';
import { useObjectUrl } from '../hooks/useObjectUrl';
import { EpisodeList } from './EpisodeList';
import { GenreChips } from './GenreChips';
import { Player } from './Player';

interface SeriesViewProps {
  group: SeriesGroup;
  genres: string[];
  playingIndex: number | null;
  durations: Record<string, number>;
  speed: number;
  autoNext: boolean;
  getProgress: (file: File) => ProgressEntry;
  saveProgress: (file: File, time: number, duration: number) => void;
  recordDuration: (file: File, duration: number) => void;
  onPlay: (index: number) => void;
  onPrev: () => void;
  onNext: () => void;
  onEnded: () => void;
  onPlayingChange: (playing: boolean) => void;
  onNativeFinished: (data: NativeFinished) => void;
  onAddGenre: () => void;
  onRemoveGenre: (genre: string) => void;
}

export function SeriesView({
  group,
  genres,
  playingIndex,
  durations,
  speed,
  autoNext,
  getProgress,
  saveProgress,
  recordDuration,
  onPlay,
  onPrev,
  onNext,
  onEnded,
  onPlayingChange,
  onNativeFinished,
  onAddGenre,
  onRemoveGenre,
}: SeriesViewProps) {
  const backgroundFile = group.background ?? group.cover;
  const backgroundUrl = useObjectUrl(backgroundFile);
  const currentFile =
    playingIndex !== null ? group.videos[playingIndex] ?? null : null;
  const subtitle = currentFile ? findSubtitle(group, currentFile) : undefined;

  return (
    <div className="series-layout">
      <section className="stage">
        <div
          className="stage-bg"
          style={
            backgroundUrl ? { backgroundImage: `url(${backgroundUrl})` } : undefined
          }
        />
        <div className="stage-overlay" />

        {currentFile ? (
          <Player
            file={currentFile}
            videos={group.videos}
            subtitle={subtitle}
            getSubtitle={(video) => findSubtitle(group, video)}
            seriesName={group.name}
            index={playingIndex ?? 0}
            total={group.videos.length}
            isMovie={group.isMovie}
            speed={speed}
            autoNext={autoNext}
            getProgress={getProgress}
            saveProgress={saveProgress}
            recordDuration={recordDuration}
            onEnded={onEnded}
            onPlayingChange={onPlayingChange}
            onNativeFinished={onNativeFinished}
            onPrev={onPrev}
            onNext={onNext}
          />
        ) : (
          <>
            <div className="series-header">
              <h2 className="series-title">{group.name}</h2>
              <GenreChips
                genres={genres}
                onAdd={onAddGenre}
                onRemove={onRemoveGenre}
              />
            </div>
            <div className="stage-idle">
              <span className="stage-idle-icon">▶</span>
              <span>Selecciona un episodio para comenzar</span>
            </div>
          </>
        )}
      </section>

      <aside className="sidebar">
        {group.isChristmas && (
          <div className="christmas-banner sidebar-banner">
            <b>Especial Navidad</b>
            <span>Contenido para estas fiestas</span>
          </div>
        )}
        <EpisodeList
          videos={group.videos}
          isMovie={group.isMovie}
          playingIndex={playingIndex}
          durations={durations}
          getProgress={getProgress}
          onPlay={onPlay}
        />
      </aside>
    </div>
  );
}
