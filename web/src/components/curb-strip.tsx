'use client';
// a loading zone's picture: who is parked in its bays now (seen), who is on the way and gets a bay (predicted),
// and who is on the way and should find it full (predicted). zoneStatus() says it in one line, ZoneQueue row by row.
import type { State } from '@/lib/store';
import type { Clash } from '@/lib/types';
import { approaching, schedule } from '@/lib/derive';
import { roughMin } from '@/lib/format';

// under a slot: how long until that van gets there, in the same words as the rest of the page
export const soon = (s: number) => (s < 15 ? 'now' : s < 60 ? `${Math.round(s)} s` : roughMin(s));

export type Strip = {
  cap: number;
  parked: { id: string; leavesS: number }[];
  over: string[]; // parked with no bay, right now
  fits: { id: string; etaS: number }[];
  waits: { id: string; etaS: number; waitS: number }[];
};

export function stripFor(st: State, zoneId: string, clashes: Clash[] = Object.values(st.clashes)): Strip {
  const z = st.zones[zoneId];
  const mine = clashes.filter((c) => c.zoneId === zoneId);
  const cap = z?.capacity ?? mine[0]?.capacity ?? 1;
  const s: Strip = { cap, parked: [], over: [], fits: [], waits: [] };
  const sch = z ? schedule(st, z) : null;
  if (sch) {
    sch.lanes.forEach((l) => { if (l.parked) s.parked.push({ id: l.parked, leavesS: l.blocks[0]?.to ?? 0 }); });
    s.over = [...sch.extraParked];
    for (const a of sch.arrivals) {
      const c = mine.find((x) => x.vehicleId === a.vehicleId);
      if (c || a.conflict) s.waits.push({ id: a.vehicleId, etaS: a.etaS, waitS: c?.waitS ?? a.waitS });
      else s.fits.push({ id: a.vehicleId, etaS: a.etaS });
    }
  } else if (z) {
    for (const a of approaching(st, zoneId)) (a.conflict ? s.waits : s.fits).push({ id: a.v.vehicleId, etaS: a.etaS, waitS: 0 } as never);
  }
  for (const c of mine) if (!s.waits.some((w) => w.id === c.vehicleId)) s.waits.push({ id: c.vehicleId, etaS: c.etaS, waitS: c.waitS });
  s.waits.sort((a, b) => a.etaS - b.etaS);
  return s;
}

const short = (id: string) => id.replace('VAN-', '');
const vans = (n: number) => `${n} ${n === 1 ? 'van' : 'vans'}`;
const bays = (n: number) => `${n} ${n === 1 ? 'bay' : 'bays'}`;

// one plain sentence per zone, the same words on the map, in the lists and in the decision.
//   free = some bay has no van seen in it, full = every bay taken, wait = a van on its way should find it full
export type Tone = 'free' | 'full' | 'wait';
export function zoneStatus(s: Strip): { tone: Tone; headline: string; detail: string } {
  const free = Math.max(0, s.cap - s.parked.length - s.over.length);
  const now = s.cap === 1 ? (free ? 'Bay free' : 'Bay taken') : free ? `${free} of ${bays(s.cap)} free` : `All ${bays(s.cap)} taken`;
  if (s.waits.length) return { tone: 'wait', headline: `${vans(s.waits.length)} may wait`, detail: `${now} now` };
  if (!free) return { tone: 'full', headline: 'Full', detail: s.fits.length ? `${now} · ${vans(s.fits.length)} on the way` : now };
  return { tone: 'free', headline: now, detail: s.fits.length ? `${vans(s.fits.length)} on the way` : 'Nothing on the way' };
}

export const toneText: Record<Tone, string> = { free: 'text-free', full: 'text-busy', wait: 'text-conflict' };
export const toneDot: Record<Tone, string> = { free: 'bg-free', full: 'bg-busy', wait: 'bg-conflict' };

export function stripLabel(name: string, s: Strip) {
  const z = zoneStatus(s);
  return `${name}: ${z.headline}. ${z.detail}.`;
}

// the zone, bay by bay and van by van, in the order things happen. plain rows, no symbols to learn.
// focus = the van this decision is about.
export function ZoneQueue({ s, focus }: { s: Strip; focus?: string }) {
  const empty = Math.max(0, s.cap - s.parked.length);
  const me = (id: string) => (focus === id ? <span className="ml-1.5 rounded bg-ink px-1 py-px text-[11px] font-semibold text-panel">this van</span> : null);
  const arr = (t: number) => (t < 15 ? 'arriving now' : <>arrives in <span className="data">{soon(t)}</span></>);
  type R = { key: string; dot: string; who: React.ReactNode; what: React.ReactNode; red?: boolean };
  const rows: R[] = [
    ...s.parked.map((p) => ({ key: `p-${p.id}`, dot: 'bg-ink', who: <><b className="data font-semibold">{p.id}</b>{me(p.id)}</>, what: p.leavesS > 30 ? <>parked, leaves in about <span className="data">{roughMin(p.leavesS)}</span></> : 'parked, about to leave' })),
    ...Array.from({ length: empty }, (_, i) => ({ key: `e-${i}`, dot: 'border border-line-strong bg-panel', who: <span className="text-ink-2">Bay free</span>, what: 'no van seen there now' })),
    ...s.over.map((id) => ({ key: `o-${id}`, dot: 'bg-conflict', who: <><b className="data font-semibold">{id}</b>{me(id)}</>, what: 'stopped there with no bay (double-parked)', red: true })),
    ...s.fits.map((f) => ({ key: `f-${f.id}`, dot: 'border-[1.5px] border-dashed border-ink-3', who: <><b className="data font-semibold">{f.id}</b>{me(f.id)}</>, what: <>{arr(f.etaS)}, gets a bay</> })),
    ...s.waits.map((w) => ({ key: `w-${w.id}`, dot: 'border-[1.5px] border-dashed border-conflict', who: <><b className="data font-semibold">{w.id}</b>{me(w.id)}</>, what: <>{arr(w.etaS)}, may wait{w.waitS >= 30 ? <> about <span className="data">{roughMin(w.waitS)}</span></> : null}</>, red: true })),
  ];
  return (
    <ol aria-label={`${bays(s.cap)}. ${zoneStatus(s).headline}`} className="grid grid-cols-[auto_auto_1fr] items-baseline gap-x-2.5 gap-y-1.5 text-sm">
      {rows.map((r) => (
        <li key={r.key} className="col-span-3 grid grid-cols-subgrid items-baseline">
          <span aria-hidden className={`relative top-[1px] size-2.5 rounded-[3px] ${r.dot}`} />
          <span className="whitespace-nowrap">{r.who}</span>
          <span className={r.red ? 'text-conflict' : 'text-ink-2'}>{r.what}</span>
        </li>
      ))}
    </ol>
  );
}

// the status line used in lists: a coloured dot, the headline, the detail
export function ZoneStatusLine({ s, className = '' }: { s: Strip; className?: string }) {
  const z = zoneStatus(s);
  return (
    <span className={`flex items-baseline gap-2 text-sm ${className}`}>
      <span aria-hidden className={`relative top-[-1px] size-2 shrink-0 rounded-full ${toneDot[z.tone]}`} />
      <span className={`font-semibold ${toneText[z.tone]}`}>{z.headline}</span>
      <span className="text-ink-3">{z.detail}</span>
    </span>
  );
}
