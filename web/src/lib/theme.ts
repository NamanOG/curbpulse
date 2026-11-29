'use client';
// light, dark or follow the device. system is the default (that's what the HIG asks for),
// light and dark are there for a wall screen or a projector that disagrees with the laptop.
// the choice is kept in this browser only. the script in layout.tsx applies it before first paint.
import { useCallback, useEffect, useState } from 'react';

export type Appearance = 'light' | 'dark' | 'system';
export const THEME_KEY = 'curbpulse-theme';

const read = (): Appearance => {
  try { const t = localStorage.getItem(THEME_KEY); return t === 'light' || t === 'dark' ? t : 'system'; } catch { return 'system'; }
};

export function useAppearance() {
  const [choice, setChoice] = useState<Appearance>('system');
  const [systemDark, setSystemDark] = useState(false);

  useEffect(() => {
    setChoice(read());
    const q = window.matchMedia('(prefers-color-scheme: dark)');
    const on = () => setSystemDark(q.matches);
    on();
    q.addEventListener('change', on);
    return () => q.removeEventListener('change', on);
  }, []);

  const choose = useCallback((t: Appearance) => {
    setChoice(t);
    const el = document.documentElement;
    if (t === 'system') delete el.dataset.theme; else el.dataset.theme = t;
    try { if (t === 'system') localStorage.removeItem(THEME_KEY); else localStorage.setItem(THEME_KEY, t); } catch { /* private window: works for this visit */ }
  }, []);

  return { choice, choose, dark: choice === 'dark' || (choice === 'system' && systemDark) };
}

// a small remembered flag (guide dismissed, map key closed). never anything that matters
export function useFlag(key: string, initial: boolean) {
  const [v, setV] = useState(initial);
  useEffect(() => { try { const s = localStorage.getItem(key); if (s != null) setV(s === '1'); } catch { /* fine */ } }, [key]);
  const set = useCallback((n: boolean) => { setV(n); try { localStorage.setItem(key, n ? '1' : '0'); } catch { /* fine */ } }, [key]);
  return [v, set] as const;
}
