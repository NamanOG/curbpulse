// all durations read the same way everywhere: "45 s", "3 min", "1 h 5 min"
export function duration(s: number | null | undefined) {
  if (s == null) return '–';
  if (s < 60) return `${Math.round(s)} s`;
  const m = Math.round(s / 60);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
}

// "3 min" but never "0 min", for things that are about a minute or more
export const roughMin = (s: number) => `${Math.max(1, Math.round(s / 60))} min`;

export function ago(ms: number | null, now: number) {
  if (ms == null) return 'no data yet';
  const s = Math.max(0, Math.round((now - ms) / 1000));
  return s < 2 ? 'just now' : s < 60 ? `${s} s ago` : `${Math.round(s / 60)} min ago`;
}

// 1:05 for countdowns
export function clock(s: number) {
  const t = Math.max(0, Math.round(s));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
}

// everything on the street is in bengaluru, so times are always IST
export function hhmm(ts: string | number, seconds = false) {
  return new Date(ts).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: seconds ? '2-digit' : undefined, hour12: false, timeZone: 'Asia/Kolkata' });
}
