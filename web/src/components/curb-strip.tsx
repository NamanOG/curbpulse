'use client';
// the curb strip: one picture of a loading zone, used in the decision, the zone list and (as a drawing) on the map.
// read left to right like the curb itself:
//   bays     solid slot = a van we can see parked there now, empty slot = nothing seen
//   then     dashed slots = vans on their way that get a bay
//   red tick then red dashed slots = vans on their way that won't find one
// numbers are van ids, times (when shown) are when they arrive.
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

export function stripLabel(name: string, s: Strip) {
  const parts = [`${name}: ${s.cap} ${s.cap === 1 ? 'bay' : 'bays'}`, `${s.parked.length + s.over.length} parked now`];
  if (s.fits.length) parts.push(`${s.fits.length} arriving that get a bay`);
  if (s.waits.length) parts.push(`${s.waits.length} arriving that may wait: ${s.waits.map((w) => `${w.id} about ${roughMin(w.waitS)}`).join(', ')}`);
  return parts.join(', ');
}

// size md shows ids and arrival times (decision), sm shows ids only (lists)
export function CurbStrip({ s, name, size = 'sm', focus }: { s: Strip; name: string; size?: 'sm' | 'md'; focus?: string }) {
  const empty = Math.max(0, s.cap - s.parked.length);
  const md = size === 'md';
  const box = md ? 'h-7 w-9 text-xs' : 'h-5 w-7 text-[11px]';
  const ring = (id: string) => (focus === id ? 'ring-2 ring-offset-1 ring-offset-panel ring-ink/70' : '');
  const time = (t: string, id?: string, extra?: string) => md && (
    <span className="mt-1 flex flex-col items-center text-[11px] leading-[13px] text-ink-3">
      <span className="data">{t}</span>
      {id && focus === id && <span className="whitespace-nowrap font-semibold text-ink">this van</span>}
      {extra && <span className="data whitespace-nowrap">{extra}</span>}
    </span>
  );
  const slot = (key: string, cls: string, id?: string, t?: string, extra?: string) => (
    <span key={key} className="flex flex-col items-center">
      <span className={`data grid place-items-center rounded-[6px] font-semibold ${box} ${cls} ${id ? ring(id) : ''}`}>{id ? short(id) : ''}</span>
      {t != null && time(t, id, extra)}
    </span>
  );
  return (
    <span role="img" aria-label={stripLabel(name, s)} className="inline-flex items-start gap-1">
      {/* the curb edge: a short yellow bar, same as the mark */}
      <span aria-hidden className={`mr-0.5 w-[3px] shrink-0 rounded-full bg-kerb ${md ? 'h-7' : 'h-5'}`} />
      {s.parked.map((p) => slot(`p-${p.id}`, 'bg-ink text-panel', p.id, md ? 'parked' : undefined, md && p.leavesS > 30 ? `~${roughMin(p.leavesS)} left` : undefined))}
      {Array.from({ length: empty }, (_, i) => slot(`e-${i}`, 'border border-line-strong bg-panel', undefined, md ? 'no van' : undefined))}
      {s.over.map((id) => slot(`o-${id}`, 'bg-conflict text-panel', id, md ? 'no bay' : undefined))}
      {s.fits.map((f) => slot(`f-${f.id}`, 'border-[1.5px] border-dashed border-ink-3 text-ink-2', f.id, soon(f.etaS)))}
      {s.waits.length > 0 && <span aria-hidden className={`mx-0.5 w-[2px] shrink-0 rounded-full bg-conflict ${md ? 'h-7' : 'h-5'}`} />}
      {s.waits.map((w) => slot(`w-${w.id}`, 'border-[1.5px] border-dashed border-conflict text-conflict', w.id, soon(w.etaS)))}
    </span>
  );
}
