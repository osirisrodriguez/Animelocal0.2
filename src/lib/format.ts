export function formatTime(sec: number | undefined | null): string {
  if (!sec || !Number.isFinite(sec) || sec < 0) return '00:00';
  const total = Math.floor(sec);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n: number) => (n < 10 ? `0${n}` : String(n));
  if (h > 0) return `${h}:${pad(m)}:${pad(s)}`;
  return `${m}:${pad(s)}`;
}

export function pctOf(time: number, duration: number): number {
  if (!duration || !Number.isFinite(duration)) return 0;
  return Math.max(0, Math.min(100, Math.round((time / duration) * 100)));
}
