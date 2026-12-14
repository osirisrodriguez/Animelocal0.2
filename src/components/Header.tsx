interface HeaderProps {
  showLibraryActions: boolean;
  showBack: boolean;
  showPlaybackControls: boolean;
  canPrev: boolean;
  canNext: boolean;
  speed: number;
  autoNext: boolean;
  onLogo: () => void;
  onOpenFolder: () => void;
  onOpenFiles: () => void;
  onBack: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSpeedChange: (speed: number) => void;
  onAutoNextChange: (value: boolean) => void;
}

const SPEEDS = [0.75, 1, 1.25, 1.5, 2];

export function Header({
  showLibraryActions,
  showBack,
  showPlaybackControls,
  canPrev,
  canNext,
  speed,
  autoNext,
  onLogo,
  onOpenFolder,
  onOpenFiles,
  onBack,
  onPrev,
  onNext,
  onSpeedChange,
  onAutoNextChange,
}: HeaderProps) {
  return (
    <header className="site-header">
      <button className="logo" type="button" onClick={onLogo} title="Anime Local">
        <span className="logo-text">ANIME LOCAL</span>
      </button>

      {showLibraryActions && (
        <>
          <button className="btn pick-folder" type="button" onClick={onOpenFolder}>
            Abrir carpeta
          </button>
          <button className="btn ghost" type="button" onClick={onOpenFiles}>
            Abrir archivos
          </button>
        </>
      )}

      {showBack && (
        <button className="btn ghost back-btn" type="button" onClick={onBack}>
          ⬅ Volver
        </button>
      )}

      {showPlaybackControls && (
        <>
          <button
            className="btn ghost icon-btn"
            type="button"
            title="Episodio anterior (P)"
            onClick={onPrev}
            disabled={!canPrev}
          >
            ⏮
          </button>
          <button
            className="btn ghost icon-btn"
            type="button"
            title="Episodio siguiente (N)"
            onClick={onNext}
            disabled={!canNext}
          >
            ⏭
          </button>
          <div className="custom-select-wrapper">
            <select
              value={speed}
              title="Velocidad de reproducción"
              onChange={(event) => onSpeedChange(Number(event.currentTarget.value))}
            >
              {SPEEDS.map((value) => (
                <option key={value} value={value}>
                  {value}x
                </option>
              ))}
            </select>
            <span className="select-arrow">▼</span>
          </div>
          <label className="toggle-auto">
            <input
              type="checkbox"
              checked={autoNext}
              onChange={(event) => onAutoNextChange(event.currentTarget.checked)}
            />
            <span className="slider" />
            <span className="label-text">Siguiente automático</span>
          </label>
        </>
      )}
    </header>
  );
}
