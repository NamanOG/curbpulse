'use client';
import { X } from 'lucide-react';
// whatever you picked, over the map. the same facts as the list, plus the bits that need a van or zone to make sense.
import type { State } from '@/lib/store';
import { curbPlace, curbs, isStopped, stopName, vanState, type Selection } from '@/lib/derive';
import { duration, hhmm, roughMin } from '@/lib/format';
import { stripFor, ZoneQueue, ZoneStatusLine } from './curb-strip';
import { vanLine, VanMark } from './vehicles';

export function Details({ st, selected, onClose, onSelect }: { st: State; selected: Selection; onClose: () => void; onSelect: (s: Selection) => void }) {
  if (!selected) return null;
  let body: React.ReactNode = null, title = '', kicker = '';

  if (selected.kind === 'van') {
    const v = st.vans[selected.id];
    if (!v) return null;
    const s = vanState(st, v);
    const c = st.clashes[v.vehicleId];
    const to = v.heading ? st.zones[v.heading] : null;
    kicker = isStopped(v) ? 'Stopped' : 'Moving';
    title = v.vehicleId;
    body = (
      <>
        <p className="flex items-center gap-2"><VanMark v={v} conflict={!!c} />{vanLine(s)}</p>
        <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
          <dt className="text-ink-3">Speed</dt><dd className="data">{Math.round(v.speed)} km/h</dd>
          {to && <><dt className="text-ink-3">Next zone</dt><dd><button type="button" className="underline decoration-line-strong underline-offset-2 hover:decoration-ink" onClick={() => onSelect({ kind: 'zone', id: to.zoneId })}>{to.name}</button></dd></>}
          {v.plan && v.plan !== v.heading && v.plan !== v.zoneId && <><dt className="text-ink-3">Plan</dt><dd>{stopName(st, v.plan)}</dd></>}
          <dt className="text-ink-3">Last GPS</dt><dd className="data">{hhmm(v.ts, true)}</dd>
        </dl>
        {c && (
          <p className="mt-3 rounded-lg bg-conflict-soft px-3 py-2">
            Predicted to find {c.zoneName} full on arrival, expected wait about <span className="data font-semibold">{roughMin(c.waitS)}</span>. What to do is in Vans that may wait.
          </p>
        )}
      </>
    );
  } else if (selected.kind === 'zone') {
    const z = st.zones[selected.id];
    if (!z) return null;
    kicker = 'Loading zone';
    title = z.name;
    body = (
      <>
        <ZoneStatusLine s={stripFor(st, z.zoneId)} />
        <div className="mt-2 rounded-xl bg-sunk px-3 py-2.5"><ZoneQueue s={stripFor(st, z.zoneId)} /></div>
        <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
          <dt className="text-ink-3">Stops, last 15 min</dt><dd className="data">{z.arrivals15m}</dd>
          <dt className="text-ink-3">A stop takes about</dt><dd className="data">{z.coverage === 'low' ? 'not known yet' : duration(z.avgDwellSec)}</dd>
        </dl>
        {z.coverage === 'low' && <p className="mt-2 text-ink-3">Few stops seen here yet, so waits here are a rough guess.</p>}
      </>
    );
  } else {
    const c = curbs(st).find((x) => x.spot.spotId === selected.id);
    if (!c) return null;
    kicker = 'Discovered curb';
    title = `Curb ${c.n}`;
    body = (
      <>
        <p>{curbPlace(c)}</p>
        <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
          <dt className="text-ink-3">Stops</dt><dd className="data">{c.spot.stops}</dd>
          <dt className="text-ink-3">Vans</dt><dd className="data">{c.spot.vans}</dd>
          <dt className="text-ink-3">Average stop</dt><dd className="data">{duration(c.spot.avgDwellSec)}</dd>
          <dt className="text-ink-3">Position</dt><dd className="data">{c.spot.lat.toFixed(5)}, {c.spot.lon.toFixed(5)}</dd>
        </dl>
        <p className="mt-2 text-ink-3">Outside every mapped zone. Vans keep stopping here, so it may be a curb worth adding.</p>
      </>
    );
  }

  return (
    <div role="dialog" aria-label={`${kicker}: ${title}`}
      className="absolute right-3 top-3 z-10 w-[300px] overflow-hidden rounded-2xl border border-line bg-panel text-sm lift max-sm:inset-x-3 max-sm:top-auto max-sm:bottom-3 max-sm:w-auto">
      <div className="flex items-start gap-2 border-b border-line px-4 py-3">
        <div className="min-w-0 flex-1">
          <p className="text-xs text-ink-3">{kicker}</p>
          <p className={`text-lg font-semibold ${selected.kind === 'zone' ? '' : 'data'}`}>{title}</p>
        </div>
        <button type="button" onClick={onClose} aria-label="Close details" className="-mr-1 grid size-9 place-items-center rounded-lg text-ink-2 hover:bg-sunk">
          <X size={16} strokeWidth={1.75} aria-hidden />
        </button>
      </div>
      <div className="max-h-[50dvh] overflow-y-auto px-4 py-3 max-sm:max-h-[32dvh]">{body}</div>
    </div>
  );
}
