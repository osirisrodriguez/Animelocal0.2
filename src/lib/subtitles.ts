import { nativeUrlOf } from './native';

export function srtToVtt(text: string): string {
  const body = text
    .replace(/^\uFEFF/, '')
    .replace(/\r/g, '')
    .replace(/(\d{1,2}:\d{2}:\d{2}),(\d{3})/g, '$1.$2');
  return `WEBVTT\n\n${body}`;
}

async function readText(file: File): Promise<string> {
  const nativeUrl = nativeUrlOf(file);
  if (nativeUrl) {
    const response = await fetch(nativeUrl);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.text();
  }
  return file.text();
}

export async function createSubtitleUrl(file: File): Promise<string | null> {
  try {
    let text = await readText(file);
    if (/\.srt$/i.test(file.name)) text = srtToVtt(text);
    if (!text.trimStart().startsWith('WEBVTT')) text = `WEBVTT\n\n${text}`;
    return URL.createObjectURL(new Blob([text], { type: 'text/vtt;charset=utf-8' }));
  } catch {
    return null;
  }
}
