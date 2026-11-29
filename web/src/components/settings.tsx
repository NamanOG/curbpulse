'use client';
// settings: appearance, auto-send, and the guide. a native dialog, so focus, escape and the backdrop just work.
import { useEffect, useRef } from 'react';
import { CircleHelp, Monitor, Moon, Sun, X } from 'lucide-react';
import type { Appearance } from '@/lib/theme';
import { AutoSend } from './conflicts';

const CHOICES: { id: Appearance; label: string; icon: React.ReactNode }[] = [
  { id: 'light', label: 'Light', icon: <Sun size={16} strokeWidth={1.75} aria-hidden /> },
  { id: 'dark', label: 'Dark', icon: <Moon size={16} strokeWidth={1.75} aria-hidden /> },
  { id: 'system', label: 'System', icon: <Monitor size={16} strokeWidth={1.75} aria-hidden /> },
];

// the appearance switch on the main screen. words, not just a sun and a moon.
// on a phone the icons go so all three words fit next to the status line
export function AppearanceToggle({ value, onChange, compact = false }: { value: Appearance; onChange: (a: Appearance) => void; compact?: boolean }) {
  return (
    <div role="radiogroup" aria-label="Appearance" className="flex shrink-0 gap-0.5 rounded-lg bg-sunk p-0.5">
      {CHOICES.map((c) => {
        const on = value === c.id;
        return (
          <button key={c.id} type="button" role="radio" aria-checked={on} title={`${c.label}${c.id === 'system' ? ' (follows your device)' : ''}`} onClick={() => onChange(c.id)}
            className={`flex h-9 items-center justify-center gap-1.5 rounded-md text-xs ${compact ? 'px-2' : 'px-2.5'} ${on ? 'bg-raised font-semibold text-ink shadow-[0_1px_2px_rgba(var(--shadow-rgb),0.12)]' : 'text-ink-2 hover:text-ink'}`}>
            {!compact && c.icon}<span>{c.label}</span>
          </button>
        );
      })}
    </div>
  );
}

export function Settings({ open, onClose, appearance, onAppearance, auto, onAuto, onGuide, via }: {
  open: boolean; onClose: () => void; appearance: Appearance; onAppearance: (a: Appearance) => void;
  auto: boolean; onAuto: (v: boolean) => void; onGuide: () => void; via: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  return (
    <dialog ref={ref} onClose={onClose} aria-labelledby="settings-h"
      onClick={(e) => { if (e.target === ref.current) onClose(); }}
      className="m-auto w-[440px] max-w-[calc(100vw-32px)] rounded-2xl border border-line bg-panel p-0 text-ink lift">
      <div className="flex items-center justify-between border-b border-line py-2 pl-5 pr-2">
        <h2 id="settings-h" className="text-md font-semibold">Settings</h2>
        <button type="button" onClick={onClose} aria-label="Close settings" className="grid size-10 place-items-center rounded-lg text-ink-2 hover:bg-sunk hover:text-ink">
          <X size={18} strokeWidth={1.75} aria-hidden />
        </button>
      </div>
      <div className="flex flex-col gap-6 px-5 py-5">
        <fieldset>
          <legend className="text-sm font-semibold">Appearance</legend>
          <div role="radiogroup" aria-label="Appearance" className="mt-2 grid grid-cols-3 gap-1 rounded-xl bg-sunk p-1">
            {CHOICES.map((c) => (
              <button key={c.id} type="button" role="radio" aria-checked={appearance === c.id} onClick={() => onAppearance(c.id)}
                className={`flex h-9 items-center justify-center gap-1.5 rounded-lg text-sm ${appearance === c.id ? 'bg-raised font-semibold text-ink shadow-[0_1px_2px_rgba(var(--shadow-rgb),0.12)]' : 'text-ink-2 hover:text-ink'}`}>
                {c.icon}{c.label}
              </button>
            ))}
          </div>
          <p className="mt-1.5 text-sm text-ink-3">System follows your device. Saved in this browser.</p>
        </fieldset>

        <AutoSend auto={auto} onAuto={onAuto} inset={false} />

        <div>
          <p className="text-sm font-semibold">Help</p>
          <button type="button" onClick={() => { onGuide(); onClose(); }} className="mt-1.5 flex h-9 items-center gap-1.5 rounded-lg border border-line px-3 text-sm hover:bg-sunk">
            <CircleHelp size={16} strokeWidth={1.75} aria-hidden /> Show How CurbPulse works
          </button>
        </div>

        <div className="text-sm text-ink-3">
          <p className="font-semibold text-ink-2">About the data</p>
          <p className="mt-1">Simulated fleet: 8 test vans from our own GPS generator, streamed and processed through {via}. No real drivers. Parked counts come from the vans&apos; GPS. Arrivals, waits and conflicts are predictions. CurbPulse never says a bay is free.</p>
        </div>
      </div>
    </dialog>
  );
}
