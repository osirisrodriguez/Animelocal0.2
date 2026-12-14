import { useState } from 'react';
import type { ProgressEntry, SeriesGroup } from '../types';
import { baseName, findImageForName } from '../lib/files';
import { formatTime, pctOf } from '../lib/format';
import { fileKey } from '../lib/storage';
import { useObjectUrl } from '../hooks/useObjectUrl';
import { GenreChips } from './GenreChips';

interface MovieGridProps {
  group: SeriesGroup;
  genres: string[];
  durations: Record<string, number>;
  getProgress: (file: File) => ProgressEntry;
  onPlay: (index: number) => void;
  onAddGenre: () => void;
  onRemoveGenre: (genre: string) => void;
}

function MovieCard({
  group,
  file,
  index,
  durations,
  getProgress,
  onPlay,
}: {
  group: SeriesGroup;
  file: File;
  index: number;
  durations: Record<string, number>;
  getProgress: (file: File) => ProgressEntry;
  onPlay: (index: number) => void;
}) {
  const key = fileKey(file);
  const progress = getProgress(file);
  const duration = progress.d || durations[key] || 0;
  const attempted = progress.d > 0 || key in durations;
  const pct = pctOf(progress.t, duration);
  const title = baseName(file.name);
  const image = findImageForName(group, file.name) ?? group.cover;
  const imageUrl = useObjectUrl(image);
  const status = duration
    ? `${formatTime(progress.t)} / ${formatTime(duration)} · ${pct}%`
    : attempted
      ? 'Duración desconocida'
      : 'Cargando…';

  return (
    <div
      className={`series-card movie-card${pct > 92 ? ' done' : ''}`}
      role="button"
      tabIndex={0}
      onClick={() => onPlay(index)}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          onPlay(index);
        }
      }}
    >
      {imageUrl ? (
        <img className="poster" src={imageUrl} alt={title} loading="lazy" />
      ) : (
        <div className="poster placeholder">
          <span>{title}</span>
        </div>
      )}
      <div className="info">
        <span className="title">{title}</span>
        <span className="eps-count">{status}</span>
      </div>
    </div>
  );
}

export function MovieGrid({
  group,
  genres,
  durations,
  getProgress,
  onPlay,
  onAddGenre,
  onRemoveGenre,
}: MovieGridProps) {
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const filtered = group.videos
    .map((file, index) => ({ file, index }))
    .filter(({ file }) => !q || baseName(file.name).toLowerCase().includes(q));

  return (
    <div className="catalog-page movie-page">
      <div className="page-head">
        <div className="page-title-row">
          <h2>{group.name}</h2>
          <span className="page-count">
            {group.videos.length} {group.videos.length === 1 ? 'película' : 'películas'}
          </span>
        </div>
        <GenreChips genres={genres} onAdd={onAddGenre} onRemove={onRemoveGenre} />
      </div>

      {group.isChristmas && (
        <div className="christmas-banner">
          <b>Especial Navidad</b>
          <span>Películas para disfrutar en estas fiestas</span>
        </div>
      )}

      <div className="catalog-search-wrap">
        <input
          className="search-input catalog-search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Buscar película…"
        />
      </div>

      <div className="catalog-grid movie-grid">
        {filtered.map(({ file, index }) => (
          <MovieCard
            key={fileKey(file)}
            group={group}
            file={file}
            index={index}
            durations={durations}
            getProgress={getProgress}
            onPlay={onPlay}
          />
        ))}
      </div>

      {!filtered.length && (
        <div className="empty-state">
          <b>Sin resultados</b>
          <span>Prueba con otro nombre de película.</span>
        </div>
      )}
    </div>
  );
}
