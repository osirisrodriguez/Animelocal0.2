import { useState } from 'react';
import type { Catalog as CatalogType, ContinueItem } from '../types';
import { ContinueWatching } from './ContinueWatching';
import { SeriesCard } from './SeriesCard';

interface CatalogProps {
  loaded: boolean;
  catalog: CatalogType;
  continueItems: ContinueItem[];
  hiddenSeries: string[];
  hiddenOnly: boolean;
  onOpenFolder: () => void;
  onOpenFiles: () => void;
  onOpenSeries: (name: string) => void;
  onContinue: (item: ContinueItem) => void;
  onToggleHidden: (name: string) => void;
  onExitHidden: () => void;
}

export function Catalog({
  loaded,
  catalog,
  continueItems,
  hiddenSeries,
  hiddenOnly,
  onOpenFolder,
  onOpenFiles,
  onOpenSeries,
  onContinue,
  onToggleHidden,
  onExitHidden,
}: CatalogProps) {
  const [query, setQuery] = useState('');
  const [showHidden, setShowHidden] = useState(false);
  const allNames = Object.keys(catalog);
  const hiddenInCatalog = hiddenSeries.filter((name) => !!catalog[name]);
  const hiddenSet = new Set(hiddenSeries);
  const q = query.trim().toLowerCase();

  const names = (hiddenOnly ? hiddenInCatalog : allNames)
    .filter((name) => !q || name.toLowerCase().includes(q))
    .filter((name) => hiddenOnly || showHidden || !hiddenSet.has(name));

  const showContinue = loaded && !hiddenOnly && !q && continueItems.length > 0;
  const hasAnyVideo = allNames.length > 0;

  return (
    <div className="catalog-page">
      {!loaded ? (
        <section className="welcome-card">
          <div className="welcome-kicker">Tu biblioteca, sin servidores</div>
          <h2 className="welcome-title">
            <span className="dotted">ANIME LOCAL</span>
          </h2>
          <b>Abre tu carpeta de episodios</b>
          <p>
            Los videos se reproducen directamente desde tu equipo. No se sube nada a
            ningún servidor y no hay cuentas ni nubes de por medio.
          </p>
          <div className="welcome-actions">
            <button className="btn pick-folder" type="button" onClick={onOpenFolder}>
              Abrir carpeta
            </button>
            <button className="btn ghost" type="button" onClick={onOpenFiles}>
              Abrir archivos
            </button>
          </div>
          <small>
            También puedes arrastrar archivos o carpetas a esta ventana. Los subtítulos
            .srt/.vtt con el mismo nombre del video se cargan solos.
          </small>
        </section>
      ) : (
        <>
          <div className="catalog-search-wrap">
            <input
              className="search-input catalog-search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={
                hiddenOnly
                  ? 'Buscar anime oculto…'
                  : hasAnyVideo
                    ? 'Buscar serie…'
                    : 'Buscar…'
              }
            />
          </div>

          {hiddenOnly ? (
            <div className="hidden-view-banner">
              <div>
                <b>Animes ocultos</b>
                <span>Contenido oculto del catálogo</span>
              </div>
              <button className="btn ghost" type="button" onClick={onExitHidden}>
                Volver al catálogo
              </button>
            </div>
          ) : (
            hiddenInCatalog.length > 0 && (
              <div className="catalog-toolbar">
                <button
                  className="btn ghost hide-toggle"
                  type="button"
                  onClick={() => setShowHidden((value) => !value)}
                >
                  {showHidden
                    ? 'Ocultar series ocultas'
                    : `Mostrar ocultas (${hiddenInCatalog.length})`}
                </button>
              </div>
            )
          )}

          {showContinue && <ContinueWatching items={continueItems} onOpen={onContinue} />}

          <div className="catalog-grid">
            {names.map((name) => {
              const group = catalog[name];
              const isHidden = hiddenSet.has(name);
              return (
                <SeriesCard
                  key={name}
                  group={group}
                  dimmed={isHidden && !hiddenOnly}
                  isHidden={isHidden}
                  onOpen={() => onOpenSeries(name)}
                  onToggleHidden={() => onToggleHidden(name)}
                />
              );
            })}
          </div>

          {!hasAnyVideo && (
            <div className="empty-state">
              <b>No se encontraron videos compatibles</b>
              <span>
                Formatos admitidos: mp4, mkv, webm, m4v, mov, avi y ogv.
              </span>
            </div>
          )}

          {hasAnyVideo && !names.length && (
            <div className="empty-state">
              <b>
                {hiddenOnly
                  ? 'No hay animes ocultos'
                  : q
                    ? `Sin resultados para “${query.trim()}”`
                    : 'No hay series que mostrar'}
              </b>
              {hiddenOnly && <span>Oculta series desde el catálogo con el botón ✕.</span>}
            </div>
          )}
        </>
      )}
    </div>
  );
}
