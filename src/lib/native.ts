import { Capacitor, registerPlugin } from '@capacitor/core';

export interface NativeFileMeta {
  id: string;
  name: string;
  path: string;
  mime: string;
  size: number;
  lastModified: number;
  kind: 'video' | 'subtitle' | 'image' | 'other';
  url: string;
  uri: string;
}

export interface NativeScanResult {
  files: NativeFileMeta[];
  baseUrl: string;
}

export interface NativePlayItem {
  id: string;
  subtitleId?: string;
}

export interface NativePlayOptions {
  items: NativePlayItem[];
  startId: string;
  startSeconds: number;
  speed: number;
  autoNext: boolean;
  title: string;
}

export interface NativeProgressItem {
  id: string;
  position: number;
  duration: number;
}

export interface NativeFinished {
  reason: 'ended' | 'closed' | 'error';
  index: number;
  speed: number;
  message?: string;
  items: NativeProgressItem[];
  at: number;
}

export interface PluginListenerHandle {
  remove: () => Promise<void>;
}

export interface AnimePlayerPlugin {
  pickFolder(): Promise<NativeScanResult>;
  pickFiles(): Promise<NativeScanResult>;
  loadLast(): Promise<NativeScanResult>;
  getDurations(options: { ids: string[] }): Promise<{ durations: Record<string, number> }>;
  play(options: NativePlayOptions): Promise<void>;
  stop(): Promise<void>;
  consumeFinished(): Promise<{ finished?: NativeFinished }>;
  addListener(
    eventName: 'finished',
    listener: (data: NativeFinished) => void,
  ): Promise<PluginListenerHandle>;
}

export const isNative = Capacitor.isNativePlatform();

export const AnimePlayer = registerPlugin<AnimePlayerPlugin>('AnimePlayer');

export interface MediaFile extends File {
  nativeId?: string;
  nativeUrl?: string;
  nativeUri?: string;
}

export function nativeIdOf(file: File | null | undefined): string | undefined {
  return file ? (file as MediaFile).nativeId : undefined;
}

export function nativeUrlOf(file: File | null | undefined): string | undefined {
  return file ? (file as MediaFile).nativeUrl : undefined;
}

export function fileFromNative(meta: NativeFileMeta): File {
  const file = virtualFile({
    name: meta.name,
    path: meta.path,
    size: meta.size,
    lastModified: meta.lastModified,
    url: meta.url,
    mime: meta.mime,
  });
  defineValue(file, 'nativeId', meta.id);
  defineValue(file, 'nativeUri', meta.uri);
  return file;
}

export interface VirtualFileMeta {
  name: string;
  path: string;
  size: number;
  lastModified: number;
  url: string;
  mime?: string;
}

function defineValue(target: object, key: string, value: unknown): void {
  try {
    Object.defineProperty(target, key, {
      value,
      configurable: true,
      enumerable: true,
    });
  } catch {
    // Si el motor no permite sombrear la propiedad, se ignora.
  }
}

/**
 * Crea un File "virtual" sin contenido: los bytes viven en una URL HTTP.
 * Se usa para archivos nativos y para la biblioteca web servida por Vite.
 */
export function virtualFile(meta: VirtualFileMeta): File {
  const file = new File([], meta.name, {
    type: meta.mime || '',
    lastModified: meta.lastModified || Date.now(),
  });
  defineValue(file, 'webkitRelativePath', meta.path.replace(/\\/g, '/'));
  defineValue(file, 'size', meta.size > 0 ? meta.size : 0);
  defineValue(file, 'nativeUrl', meta.url);
  return file;
}

export function filesFromNative(result: NativeScanResult | null | undefined): File[] {
  if (!result || !Array.isArray(result.files)) return [];
  return result.files.map(fileFromNative);
}

export function mediaUrl(file: File | null | undefined): string | null {
  if (!file) return null;
  const nativeUrl = nativeUrlOf(file);
  if (nativeUrl) return nativeUrl;
  try {
    return URL.createObjectURL(file);
  } catch {
    return null;
  }
}

export function revokeMediaUrl(url: string | null | undefined): void {
  if (!url || !url.startsWith('blob:')) return;
  try {
    URL.revokeObjectURL(url);
  } catch {
    // ignore
  }
}
