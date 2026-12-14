import { useCallback, useState } from 'react';
import type { Catalog } from '../types';
import { buildCatalog } from '../lib/files';
import { migrateLegacyProgress, purgeProgress } from '../lib/storage';

export interface CatalogApi {
  catalog: Catalog;
  loaded: boolean;
  loadFiles: (files: File[]) => Catalog;
}

export function useCatalog(): CatalogApi {
  const [catalog, setCatalog] = useState<Catalog>({});
  const [loaded, setLoaded] = useState(false);

  const loadFiles = useCallback((files: File[]) => {
    if (!files.length) return catalog;
    files.forEach(migrateLegacyProgress);
    purgeProgress();
    const groups = buildCatalog(files);
    setCatalog(groups);
    setLoaded(true);
    return groups;
  }, [catalog]);

  return { catalog, loaded, loadFiles };
}
