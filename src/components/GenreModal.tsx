import { useEffect, useRef, useState } from 'react';
import { GENRE_SUGGESTIONS } from '../lib/files';

interface GenreModalProps {
  seriesName: string;
  initialGenres: string[];
  onClose: () => void;
  onSave: (genres: string[]) => void;
}

export function GenreModal({
  seriesName,
  initialGenres,
  onClose,
  onSave,
}: GenreModalProps) {
  const [value, setValue] = useState(initialGenres.join(', '));
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const addSuggestion = (genre: string) => {
    const current = value
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);
    if (!current.some((item) => item.toLowerCase() === genre.toLowerCase())) {
      current.push(genre);
    }
    setValue(current.join(', '));
    inputRef.current?.focus();
  };

  const submit = () => {
    const clean = Array.from(
      new Set(
        value
          .split(',')
          .map((item) => item.trim())
          .filter(Boolean),
      ),
    ).slice(0, 12);
    onSave(clean);
  };

  return (
    <div
      className="genre-modal"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <form
        className="genre-modal-box"
        role="dialog"
        aria-modal="true"
        aria-labelledby="genre-modal-title"
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <h3 id="genre-modal-title">Editar géneros</h3>
        <p className="genre-modal-sub">{seriesName} · Sepáralos con comas</p>
        <input
          ref={inputRef}
          className="genre-input"
          type="text"
          placeholder="Acción, Aventura, Fantasía…"
          autoComplete="off"
          value={value}
          onChange={(event) => setValue(event.target.value)}
        />
        <div className="genre-suggestions">
          {GENRE_SUGGESTIONS.map((genre) => (
            <button
              className="genre-suggestion"
              type="button"
              key={genre}
              onClick={() => addSuggestion(genre)}
            >
              {genre}
            </button>
          ))}
        </div>
        <div className="genre-modal-actions">
          <button className="btn ghost" type="button" onClick={onClose}>
            Cancelar
          </button>
          <button className="btn" type="submit">
            Guardar
          </button>
        </div>
      </form>
    </div>
  );
}
