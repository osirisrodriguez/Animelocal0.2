import type { SeriesGroup } from '../types';
import { useObjectUrl } from '../hooks/useObjectUrl';

interface SeriesCardProps {
  group: SeriesGroup;
  dimmed: boolean;
  isHidden: boolean;
  onOpen: () => void;
  onToggleHidden: () => void;
}

export function SeriesCard({
  group,
  dimmed,
  isHidden,
  onOpen,
  onToggleHidden,
}: SeriesCardProps) {
  const coverUrl = useObjectUrl(group.cover);
  const count = group.videos.length;
  const countLabel = group.isMovie
    ? count === 1
      ? 'Película'
      : 'Películas'
    : count === 1
      ? 'Episodio'
      : 'Episodios';

  return (
    <div
      className={`series-card${dimmed ? ' hidden-series' : ''}`}
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          onOpen();
        }
      }}
    >
      {coverUrl ? (
        <img className="poster" src={coverUrl} alt={group.name} loading="lazy" />
      ) : (
        <div className="poster placeholder">
          <span>{group.name}</span>
        </div>
      )}
      <div className="info">
        <span className="title">{group.name}</span>
        <span className="eps-count">
          {count} {countLabel}
        </span>
      </div>
      <button
        className="card-action"
        type="button"
        title={isHidden ? 'Mostrar serie' : 'Ocultar serie'}
        onClick={(event) => {
          event.stopPropagation();
          onToggleHidden();
        }}
      >
        {isHidden ? '↺' : '✕'}
      </button>
    </div>
  );
}
