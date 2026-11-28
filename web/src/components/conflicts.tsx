'use client';
// the job: a van is predicted to reach a loading zone while every bay is taken.
// each card says when, what happens if nothing changes, and the one thing we suggest.
import * as Switch from '@radix-ui/react-switch';
import type { State } from '@/lib/store';
import type { Clash } from '@/lib/types';
import { approaching, type Selection } from '@/lib/derive';
import { clock, duration, hhmm, roughMin } from '@/lib/format';
import { Bays } from './bays';
import { Section } from './section';

export type Sent = { at: number; status: 'sending' | 'sent' | 'failed'; to: string };
export const sentKey = (c: Clash) => `${c.vehicleId}:${c.zoneId}:${c.to?.stopId ?? ''}`;

export function Conflicts({ st, clashes, now, sent, onSend, auto, onAuto, selected, onSelect }: {
  st: State; clashes: Clash[]; now: number; sent: Record<string, Sent>; onSend: (c: Clash) => void;
  auto: boolean; onAuto: (v: boolean) => void; selected: Selection; onSelect: (s: Selection) => void;
}) {
  return (
    <Section id="conflicts" title="Conflicts" count={clashes.length}
      note="Vans predicted to reach a loading zone while every bay is taken, in the next 10 minutes.">
      <AutoSend auto={auto} onAuto={onAuto} />
      {clashes.length === 0 ? (
        <p className="mt-3 border border-dashed border-line-strong px-4 py-4 text-sm text-ink-2">
          No conflicts predicted. If one comes up it appears here with a countdown and a suggested fix.
        </p>
      ) : (
        <ul className="mt-3 flex flex-col gap-3">
          {clashes.map((c) => (
            <Card key={c.vehicleId} st={st} c={c} now={now} sent={sent[sentKey(c)]} onSend={onSend}
              picked={selected?.kind === 'van' && selected.id === c.vehicleId} onSelect={onSelect} />
          ))}
        </ul>
      )}
    </Section>
  );
}

function AutoSend({ auto, onAuto }: { auto: boolean; onAuto: (v: boolean) => void }) {
  return (
    <div className="flex items-start gap-3 bg-sunk px-3 py-2.5">
      <Switch.Root id="auto-send" checked={auto} onCheckedChange={onAuto}
        className="relative mt-0.5 h-6 w-10 shrink-0 rounded-full border border-line-strong bg-panel transition-colors duration-150 data-[state=checked]:border-ink data-[state=checked]:bg-ink">
        <Switch.Thumb className="block size-4 translate-x-[3px] rounded-full bg-ink transition-transform duration-150 data-[state=checked]:translate-x-[19px] data-[state=checked]:bg-panel" />
      </Switch.Root>
      <label htmlFor="auto-send" className="cursor-pointer text-sm">
        <span className="font-semibold">Auto-send suggestions</span>
        <span className="block text-ink-3">{auto ? 'On. Swaps and reroutes go to the van as soon as they are suggested.' : 'Off. You send each suggestion yourself.'} Holds are never sent.</span>
      </label>
    </div>
  );
}

function advice(c: Clash) {
  if (c.action === 'swap' && c.to) return {
    what: <>Swap stops: go to <b className="font-semibold">{c.to.name}</b> first, then come back.</>,
    cost: c.extraDriveS >= 30 ? `Adds about ${roughMin(c.extraDriveS)} of driving.` : 'About the same driving.',
  };
  if (c.action === 'reroute' && c.to) return {
    what: <>Park at <b className="font-semibold">{c.to.name}</b> instead and walk.</>,
    cost: `About ${duration(c.walkS)} of walking there and back${c.extraDriveS >= 30 ? `, ${roughMin(c.extraDriveS)} more driving` : ''}.`,
  };
  return { what: null, cost: 'No better zone within 900 m. Let it arrive and wait, or hold it back until a bay frees up.' };
}

function Card({ st, c, now, sent, onSend, picked, onSelect }: {
  st: State; c: Clash; now: number; sent?: Sent; onSend: (c: Clash) => void; picked: boolean; onSelect: (s: Selection) => void;
}) {
  const left = Math.max(0, c.etaS - (now - (c.seenAt ?? now)) / 1000);
  const a = advice(c);
  const others = approaching(st, c.zoneId).filter((x) => x.v.vehicleId !== c.vehicleId);
  const canSend = c.action !== 'hold' && !!c.to;
  return (
    <li className={`slide-in border bg-panel ${picked ? 'border-ink' : 'border-line-strong'} border-l-[3px] border-l-conflict`}>
      <button type="button" onClick={() => onSelect({ kind: 'van', id: c.vehicleId })} aria-label={`Show ${c.vehicleId} on the map`}
        className="flex w-full items-start gap-3 px-4 pt-3 text-left hover:bg-sunk">
        <span className="min-w-0 flex-1">
          <span className="data block text-sm font-semibold text-conflict">{c.vehicleId}</span>
          <span className="block text-md font-semibold">{c.zoneName}</span>
        </span>
        <span className="shrink-0 text-right">
          <span className="data block text-lg font-semibold" aria-live="off">{left < 15 ? 'now' : clock(left)}</span>
          <span className="block text-xs text-ink-3">{left < 15 ? 'arriving' : 'until arrival'}</span>
        </span>
      </button>

      <div className="px-4 pb-3 pt-2 text-sm">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="text-ink-3">At arrival</span>
          <Bays capacity={c.capacity} now={0} expected={c.busyAtEta + 1}
            label={`${c.busyAtEta} of ${c.capacity} bays expected taken when ${c.vehicleId} arrives`} />
          <span><span className="data">{Math.min(c.busyAtEta, c.capacity)}/{c.capacity}</span> taken{c.busyAtEta > c.capacity && <>, <span className="data">{c.busyAtEta - c.capacity}</span> already waiting</>}, expected wait <span className="data font-semibold">{roughMin(c.waitS)}</span></span>
        </p>
        {others.length > 0 && (
          <p className="mt-1 text-ink-3">Also heading here: {others.map((o, i) => (
            <span key={o.v.vehicleId}>{i > 0 && ', '}<span className="data text-ink-2">{o.v.vehicleId}</span> in <span className="data">{clock(o.etaS)}</span></span>
          ))}</p>
        )}
        {c.confidence === 'low' && <p className="mt-1 text-ink-3">Rough estimate: fewer than 3 stops seen at {c.zoneName} so far.</p>}
      </div>

      <div className="border-t border-line px-4 py-3 text-sm">
        {a.what && <p><span className="text-ink-3">Suggested </span>{a.what}</p>}
        <p className="text-ink-3">{a.cost}{c.savedS >= 60 && <> Saves about <span className="data font-semibold text-ink">{roughMin(c.savedS)}</span> overall.</>}</p>
        {canSend && (
          <div className="mt-2.5 flex flex-wrap items-center gap-3">
            {!sent || sent.status === 'failed' ? (
              <button type="button" onClick={() => onSend(c)}
                className="h-9 rounded-[3px] bg-ink px-4 text-sm font-semibold text-panel hover:bg-ink-2 active:translate-y-px">
                {sent?.status === 'failed' ? 'Try again' : `Send to ${c.vehicleId}`}
              </button>
            ) : null}
            <SentNote sent={sent} />
          </div>
        )}
      </div>
    </li>
  );
}

function SentNote({ sent }: { sent?: Sent }) {
  if (!sent) return null;
  if (sent.status === 'sending') return <span className="text-ink-3" role="status">Sending…</span>;
  if (sent.status === 'failed') return <span className="text-conflict" role="status">Couldn&apos;t reach the van. Nothing changed.</span>;
  return (
    <span className="flex items-center gap-1.5 text-ink-2" role="status">
      <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden><path d="M2.5 7.5l3 3 6-7" fill="none" stroke="currentColor" strokeWidth="2" /></svg>
      Sent at <span className="data">{hhmm(sent.at, true)}</span>. Waiting for the van&apos;s plan to change.
    </span>
  );
}
