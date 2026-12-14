import { useEffect, useState } from 'react';
import { mediaUrl, revokeMediaUrl } from '../lib/native';

interface UrlEntry {
  file: File;
  url: string;
}

/**
 * Crea un object URL por archivo (o usa la URL local nativa en Android) y lo
 * revoca al cambiar o desmontar. Devuelve null hasta que el efecto ha creado el
 * URL, evitando mostrar brevemente un URL ya revocado del archivo anterior.
 */
export function useObjectUrl(file: File | null | undefined): string | null {
  const [entry, setEntry] = useState<UrlEntry | null>(null);

  useEffect(() => {
    if (!file) {
      setEntry(null);
      return;
    }
    const url = mediaUrl(file);
    if (!url) {
      setEntry(null);
      return;
    }
    setEntry({ file, url });
    return () => {
      revokeMediaUrl(url);
    };
  }, [file]);

  return entry && entry.file === file ? entry.url : null;
}
