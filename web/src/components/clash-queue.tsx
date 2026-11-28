'use client';
// heads ups as paper strips, like the flight strips in a control tower.
// each one is a van about to find its curb full, with a countdown and the one tap that fixes it.
import { AnimatePresence, motion } from 'motion/react';
import type { Clash } from '@/lib/types';
import { duration } from '@/lib/format';

export function ClashQueue({ clashes, sent, onSend, focus, onFocus, now }: {
  clashes: Clash[]; sent: Record<string, boolean>; onSend: (c: Clash) => void; focus: string | null; onFocus: (id: string) => void; now: number;
}) {
  return (
    <ul className="flex flex-col gap-3">
      <AnimatePresence initial={false} mode="popLayout">
        {clashes.length === 0 && (
          <motion.li key="clear" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}
            className="rounded-lg border border-dashed border-rule-strong px-4 py-5 text-center">
            <p className="serif text-[20px] text-cream-2">All clear on the kerb.</p>
            <p className="mt-1 text-[12.5px] text-cream-3">No van is heading for a full curb right now.</p>
          </motion.li>
        )}
        {clashes.map((c, i) => (
          <Strip key={c.vehicleId} c={c} tilt={i % 2 ? 0.35 : -0.35} sent={!!sent[c.vehicleId]} onSend={onSend} focused={focus === c.vehicleId} onFocus={onFocus} now={now} />
        ))}
      </AnimatePresence>
    </ul>
  );
}

function advice(c: Clash) {
  if (c.action === 'swap' && c.to) return { text: <>Do <b>{c.to.name}</b> first</>, button: 'Swap stops' };
  if (c.action === 'reroute' && c.to) return { text: <>Park at <b>{c.to.name}</b>, {duration(c.walkS)} walk</>, button: 'Send there' };
  return { text: <>Nothing better nearby. Arrive a bit later.</>, button: null };
}

function countdown(c: Clash, now: number) {
  const left = Math.max(0, c.etaS - (now - (c.seenAt ?? now)) / 1000);
  if (left < 15) return { big: 'now', small: 'arriving' };
  const m = Math.floor(left / 60), s = Math.floor(left % 60);
  return { big: `${m}:${String(s).padStart(2, '0')}`, small: 'to go' };
}

function Strip({ c, tilt, sent, onSend, focused, onFocus, now }: {
  c: Clash; tilt: number; sent: boolean; onSend: (c: Clash) => void; focused: boolean; onFocus: (id: string) => void; now: number;
}) {
  const a = advice(c);
  const t = countdown(c, now);
  return (
    <motion.li layout initial={{ opacity: 0, x: 40, rotate: 0 }} animate={{ opacity: 1, x: 0, rotate: focused ? 0 : tilt }}
      exit={{ opacity: 0, x: 60, transition: { duration: 0.22 } }}
      transition={{ type: 'spring', stiffness: 380, damping: 30 }}
      className={`paper relative overflow-hidden rounded-[3px] ${focused ? 'ring-2 ring-kerb' : ''}`}>
      <button type="button" onClick={() => onFocus(c.vehicleId)} className="flex w-full items-stretch text-left" aria-label={`Show ${c.vehicleId} on the map`}>
        <span className="flex w-[58px] shrink-0 flex-col items-center justify-center bg-clash text-paper">
          <span className="num text-[22px] font-semibold leading-none">{c.vehicleId.replace('VAN-', '')}</span>
          <span className="mt-1 text-[9px] font-semibold uppercase tracking-[0.14em] opacity-80">van</span>
        </span>
        <span className="min-w-0 flex-1 px-3.5 py-2.5">
          <span className="serif block truncate text-[22px] leading-tight">{c.zoneName}</span>
          <span className="block text-[12.5px] text-paper-ink-2">Full when it gets there, about {duration(c.waitS)} wait</span>
        </span>
        <span className="flex w-[64px] shrink-0 flex-col items-center justify-center border-l border-dashed border-paper-rule">
          <span className="num text-[18px] font-semibold leading-none">{t.big}</span>
          <span className="mt-1 text-[10px] uppercase tracking-[0.1em] text-paper-ink-2">{t.small}</span>
        </span>
      </button>

      <div className="flex items-center gap-3 border-t border-dashed border-paper-rule px-3.5 py-2.5">
        <p className="min-w-0 flex-1 text-[13px] leading-snug [&_b]:font-semibold">
          {a.text}
          {c.savedS >= 60 && <span className="whitespace-nowrap font-semibold text-[#2f7a3a]"> · saves {duration(c.savedS)}</span>}
        </p>
        {a.button && (
          <button type="button" disabled={sent} onClick={() => onSend(c)}
            className="shrink-0 rounded-full bg-paper-ink px-3.5 py-1.5 text-[12.5px] font-semibold text-paper transition-[transform,opacity] duration-150 hover:opacity-90 active:scale-[0.96] disabled:opacity-0">
            {a.button} →
          </button>
        )}
      </div>

      {/* the rubber stamp when it's been sent to the van */}
      <AnimatePresence>
        {sent && (
          <motion.span initial={{ opacity: 0, scale: 1.8, rotate: -14 }} animate={{ opacity: 1, scale: 1, rotate: -9 }} exit={{ opacity: 0 }}
            transition={{ type: 'spring', stiffness: 500, damping: 22 }}
            className="pointer-events-none absolute bottom-2 right-3 rounded-[4px] border-[2.5px] border-[#b5321f] px-2 py-0.5 font-mono text-[13px] font-bold uppercase tracking-[0.12em] text-[#b5321f] mix-blend-multiply">
            Sent to van
          </motion.span>
        )}
      </AnimatePresence>
    </motion.li>
  );
}
