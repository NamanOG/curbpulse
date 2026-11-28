import { ArrowRight, Clock, Footprints, Repeat2 } from 'lucide-react';
import type { Clash } from '@/lib/types';
import { duration } from '@/lib/format';

export function ClashQueue({ clashes, sending, onSend, focus, onFocus }: {
  clashes: Clash[]; sending: Record<string, boolean>; onSend: (c: Clash) => void; focus: string | null; onFocus: (id: string) => void;
}) {
  if (!clashes.length) {
    return <p className="rounded-md border border-dashed border-line px-3 py-4 text-[12.5px] text-fg-subtle">No van is heading for a full curb right now.</p>;
  }
  return (
    <ul className="flex flex-col gap-2">
      {clashes.map((c) => <ClashCard key={c.vehicleId} c={c} sending={!!sending[c.vehicleId]} onSend={onSend} focused={focus === c.vehicleId} onFocus={onFocus} />)}
    </ul>
  );
}

function advice(c: Clash) {
  if (c.action === 'swap' && c.to) return { icon: Repeat2, text: `Do ${c.to.name} first, come back after`, cost: c.extraDriveS > 30 ? `+${duration(c.extraDriveS)} driving` : 'about the same driving', button: `Swap stops` };
  if (c.action === 'reroute' && c.to) return { icon: Footprints, text: `Park at ${c.to.name} and walk`, cost: `${duration(c.walkS)} walking${c.extraDriveS > 30 ? `, +${duration(c.extraDriveS)} driving` : ''}`, button: `Send to ${c.to.name}` };
  return { icon: Clock, text: 'Nothing better nearby, slow down and arrive later', cost: `space in about ${duration(c.waitS)}`, button: null };
}

function ClashCard({ c, sending, onSend, focused, onFocus }: { c: Clash; sending: boolean; onSend: (c: Clash) => void; focused: boolean; onFocus: (id: string) => void }) {
  const a = advice(c);
  const Icon = a.icon;
  return (
    <li className={`enter rounded-md border bg-asphalt-3 ${focused ? 'border-kerb/70' : 'border-line'}`}>
      <button type="button" onClick={() => onFocus(c.vehicleId)} className="block w-full px-3 pt-2.5 text-left">
        <div className="flex items-center gap-2 text-[13px]">
          <span className="num rounded bg-clash px-1.5 py-px text-[11px] font-semibold text-white">{c.vehicleId}</span>
          <ArrowRight aria-hidden className="size-3.5 text-fg-subtle" />
          <span className="font-semibold">{c.zoneName}</span>
          <span className="ml-auto text-[12px] text-fg-muted">{c.etaS < 20 ? 'there now' : <>in <span className="num">{duration(c.etaS)}</span></>}</span>
        </div>
        <p className="mt-1.5 text-[12.5px] leading-snug text-fg-muted">
          {c.capacity === 1 ? 'The only space' : `All ${c.capacity} spaces`} will be taken{c.busyAtEta > c.capacity ? `, with ${c.busyAtEta - c.capacity} van double parked` : ''} when it gets there. It would wait about <span className="text-fg">{duration(c.waitS)}</span> or double park.
        </p>
      </button>
      <div className="mt-2 flex items-center gap-3 border-t border-line px-3 py-2">
        <Icon aria-hidden className="size-4 shrink-0 text-kerb" />
        <div className="min-w-0 flex-1">
          <div className="text-[12.5px] font-medium leading-snug">{a.text}</div>
          <div className="text-[11.5px] text-fg-subtle">
            {a.cost}{c.savedS > 0 && <> · saves <span className="text-ok">{duration(c.savedS)}</span></>}{c.confidence === 'low' && ' · low confidence'}
          </div>
        </div>
        {a.button && (
          <button type="button" disabled={sending} onClick={() => onSend(c)}
            className="shrink-0 rounded-[5px] bg-kerb px-2.5 py-1.5 text-[12px] font-semibold text-kerb-ink transition-[opacity,transform] duration-150 hover:opacity-90 active:scale-[0.97] disabled:opacity-50">
            {sending ? 'Sent' : a.button}
          </button>
        )}
      </div>
    </li>
  );
}
