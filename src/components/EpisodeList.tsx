import { useEffect, useRef, useState } from 'react';
import type { ProgressEntry } from '../types';
import { baseName, parseEpisodeNumber } from '../lib/files';
import { fileKey } from '../lib/storage';
import { formatTime, pctOf } from '../lib/format';

interface EpisodeListProps {
  videos: File[];
  isMovie: boolean;
  playingIndex: number | null;
  durations: Record<string, number>;
  getProgress: (file: File) => ProgressEntry;
  onPlay: (index: number) => void;
}

export function EpisodeList({
  videos,
  isMovie,
  playingIndex,
  durations,
  getProgress,
  onPlay,
}: EpisodeListProps) {
  const [query, setQuery] = useState('');
  const [tipBelowKey, setTipBelowKey] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const activeRef = useRef<HTMLDivElement>(null);
  const q = query.trim().toLowerCase();

  useEffect(() => {
    const list = listRef.current;
    const active = activeRef.current;
    if (!list || !active) return;
    const padding = 10;
    const bounds = list.getBoundingClientRect();
    const rect = active.getBoundingClientRect();
    if (rect.top < bounds.top + padding) {
      list.scrollTop -= bounds.top + padding - rect.top;
    } else if (rect.bottom > bounds.bottom - padding) {
      list.scrollTop += rect.bottom - (bounds.bottom - padding);
    }
  }, [playingIndex, q]);

  return (
    <div className="episode-panel">
      <input
        className="search-input episode-search"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder={isMovie ? 'Buscar película…' : 'Buscar episodio…'}
      />
      <div className="episode-list" ref={listRef}>
        {videos.map((file, index) => {
          const key = fileKey(file);
          const fullName = baseName(file.name);
          if (q && !fullName.toLowerCase().includes(q)) return null;

          const progress = getProgress(file);
          const duration = progress.d || durations[key] || 0;
          const attempted = progress.d > 0 || key in durations;
          const pct = pctOf(progress.t, duration);
          const done = pct > 92;
          const active = index === playingIndex;
          const badge = isMovie ? 'Película' : parseEpisodeNumber(fullName, index);
          const durationText = duration
            ? formatTime(duration)
            : attempted
              ? 'Desconocida'
              : 'Cargando…';
          const currentText = duration
            ? `${formatTime(progress.t)} / ${durationText}`
            : attempted
              ? 'Sin datos'
              : 'Cargando…';

          return (
            <div
              key={key}
              ref={active ? activeRef : undefined}
              className={`ep${active ? ' active' : ''}${done ? ' done' : ''}${
                tipBelowKey === key ? ' tip-below' : ''
              }`}
              role="button"
              tabIndex={0}
              onClick={() => onPlay(index)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  onPlay(index);
                }
              }}
              onMouseEnter={(event) => {
                const element = event.currentTarget;
                const list = listRef.current;
                const tooltip = element.querySelector('.ep-tooltip') as HTMLElement | null;
                if (!list || !tooltip) return;
                const bounds = list.getBoundingClientRect();
                const rect = element.getBoundingClientRect();
                const needed = tooltip.offsetHeight + 16;
                const spaceAbove = rect.top - bounds.top;
                const spaceBelow = bounds.bottom - rect.bottom;
                setTipBelowKey(
                  spaceAbove < needed && spaceBelow > spaceAbove ? key : null,
                );
              }}
              onMouseLeave={() => {
                setTipBelowKey((value) => (value === key ? null : value));
              }}
            >
              <span className="name">{fullName}</span>
              <span className="bar">
                <i style={{ width: `${pct}%` }} />
              </span>
              <div className="ep-tooltip">
                <span className="tooltip-badge">{badge}</span>
                <span className="tooltip-title">{fullName}</span>
                <div className="tooltip-info">
                  <span className="tooltip-duration">⏱ Duración: {durationText}</span>
                  <span className="tooltip-pct">{pct}%</span>
                </div>
                <div className="tooltip-time">Progreso: {currentText}</div>
              </div>
            </div>
          );
        })}
        {!videos.some((file) => !q || baseName(file.name).toLowerCase().includes(q)) && (
          <div className="episode-empty">Sin resultados.</div>
        )}
      </div>
    </div>
  );
}
