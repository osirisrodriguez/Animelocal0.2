import type { ContinueItem } from '../types';
import { baseName, findImageForName } from '../lib/files';
import { formatTime } from '../lib/format';
import { useObjectUrl } from '../hooks/useObjectUrl';

interface ContinueWatchingProps {
  items: ContinueItem[];
  onOpen: (item: ContinueItem) => void;
}

function ContinueCard({
  item,
  onOpen,
}: {
  item: ContinueItem;
  onOpen: (item: ContinueItem) => void;
}) {
  const episodeImage = findImageForName(item.group, item.file.name);
  const cover = item.group.isMovie
    ? item.group.cover ?? episodeImage
    : item.group.background ?? item.group.cover ?? episodeImage;
  const coverUrl = useObjectUrl(cover);

  return (
    <button className="continue-card" type="button" onClick={() => onOpen(item)}>
      <span className={`continue-thumb${coverUrl ? '' : ' no-cover'}`}>
        {coverUrl ? <img src={coverUrl} alt={item.series} loading="lazy" /> : null}
        <span className="continue-play">▶</span>
      </span>
      <span className="continue-body">
        <span className="continue-title">{item.series}</span>
        <span className="continue-ep">{baseName(item.file.name)}</span>
        <span className="continue-progress">
          <i style={{ width: `${item.pct}%` }} />
        </span>
        <span className="continue-meta">
          <span>
            {item.duration
              ? `${formatTime(item.progress.t)} / ${formatTime(item.duration)}`
              : `Progreso: ${formatTime(item.progress.t)}`}
          </span>
          <span className="pct">{item.pct}%</span>
        </span>
      </span>
    </button>
  );
}

export function ContinueWatching({ items, onOpen }: ContinueWatchingProps) {
  if (!items.length) return null;

  return (
    <section className="continue-section">
      <h2 className="continue-heading">
        <span>Continuar viendo</span>
        <span className="live-badge" title="Reproduciendo">
          <span className="live-dot" />
        </span>
      </h2>
      <div className="continue-row">
        {items.map((item) => (
          <ContinueCard key={item.series} item={item} onOpen={onOpen} />
        ))}
      </div>
    </section>
  );
}
