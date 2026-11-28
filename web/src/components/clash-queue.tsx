'use client';
import { AnimatePresence, motion } from 'motion/react';
import type { Clash } from '@/lib/types';
import { duration } from '@/lib/format';

export function ClashQueue({ clashes, sending, onSend, focus, onFocus }: {
  clashes: Clash[]; sending: Record<string, boolean>; onSend: (c: Clash) => void; focus: string | null; onFocus: (id: string) => void;
}) {
  return (
    <ul className="flex flex-col gap-2.5">
      <AnimatePresence initial={false}>
        {clashes.length === 0 && (
          <motion.li key="clear" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }}
            className="rounded-lg bg-sunk px-4 py-3.5 text-[13px] text-ink-2">All clear. No van is heading for a full curb.</motion.li>
        )}
        {clashes.map((c) => <ClashCard key={c.vehicleId} c={c} sending={!!sending[c.vehicleId]} onSend={onSend} focused={focus === c.vehicleId} onFocus={onFocus} />)}
      </AnimatePresence>
    </ul>
  );
}

function advice(c: Clash) {
  if (c.action === 'swap' && c.to) return { text: `Do ${c.to.name} first`, button: 'Swap stops' };
  if (c.action === 'reroute' && c.to) return { text: `Park at ${c.to.name}, ${duration(c.walkS)} walk`, button: 'Send there' };
  return { text: 'Nothing better nearby, arrive a bit later', button: null };
}

function ClashCard({ c, sending, onSend, focused, onFocus }: { c: Clash; sending: boolean; onSend: (c: Clash) => void; focused: boolean; onFocus: (id: string) => void }) {
  const a = advice(c);
  return (
    <motion.li layout initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: 24, transition: { duration: 0.18 } }}
      transition={{ type: 'spring', stiffness: 420, damping: 34 }}
      className={`rounded-lg border bg-card transition-colors ${focused ? 'border-ink' : 'border-line'}`}>
      <button type="button" onClick={() => onFocus(c.vehicleId)} className="block w-full px-4 pt-3 text-left">
        <div className="flex items-baseline gap-2">
          <span className="num text-[12px] font-semibold text-clash">{c.vehicleId}</span>
          <span className="text-[14px] font-semibold">{c.zoneName}</span>
          <span className="ml-auto text-[12px] text-ink-3">{c.etaS < 20 ? 'arriving' : `in ${duration(c.etaS)}`}</span>
        </div>
        <p className="mt-0.5 text-[13px] text-ink-2">Full when it gets there, about {duration(c.waitS)} wait</p>
      </button>
      <div className="flex items-center gap-3 px-4 pb-3 pt-2.5">
        <div className="min-w-0 flex-1 text-[13px] leading-snug">
          {a.text}
          {c.savedS >= 60 && <span className="whitespace-nowrap text-ok"> · saves {duration(c.savedS)}</span>}
        </div>
        {a.button && (
          <button type="button" disabled={sending} onClick={() => onSend(c)}
            className="shrink-0 rounded-md bg-ink px-3 py-1.5 text-[12.5px] font-medium text-paper transition-[opacity,transform] duration-150 hover:opacity-85 active:scale-[0.97] disabled:bg-ink-3">
            {sending ? 'Sent' : a.button}
          </button>
        )}
      </div>
    </motion.li>
  );
}
