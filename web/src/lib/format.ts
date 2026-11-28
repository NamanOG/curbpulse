export const minutes = (s: number | null | undefined) => (s == null ? '–' : Math.round(s / 60).toString());

export function duration(s: number | null | undefined) {
  if (s == null) return '–';
  if (s < 60) return `${Math.round(s)} s`;
  const m = Math.round(s / 60);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
}

export function ago(ms: number | null, now: number) {
  if (ms == null) return 'waiting';
  const s = Math.max(0, Math.round((now - ms) / 1000));
  return s < 2 ? 'just now' : s < 60 ? `${s}s ago` : `${Math.round(s / 60)} min ago`;
}
