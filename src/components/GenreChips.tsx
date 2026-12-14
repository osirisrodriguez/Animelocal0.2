interface GenreChipsProps {
  genres: string[];
  onRemove: (genre: string) => void;
  onAdd: () => void;
}

export function GenreChips({ genres, onRemove, onAdd }: GenreChipsProps) {
  return (
    <div className="genre-chips">
      {genres.map((genre) => (
        <span className="genre-chip" key={genre}>
          <span>{genre}</span>
          <button
            type="button"
            title="Quitar género"
            onClick={(event) => {
              event.stopPropagation();
              onRemove(genre);
            }}
          >
            ×
          </button>
        </span>
      ))}
      <button className="genre-chip genre-add" type="button" onClick={onAdd}>
        {genres.length ? '+ Género' : '+ Añadir género'}
      </button>
    </div>
  );
}
