'use client';
// whatever you picked, over the map. the same facts as the list, plus the bits that need a van or zone to make sense.
import type { State } from '@/lib/store';
import { approaching, curbPlace, curbs, isStopped, stopName, vanState, type Selection } from '@/lib/derive';
import { clock, duration, hhmm, roughMin } from '@/lib/format';
import { Bays } from './bays';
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
          <p className="mt-3 border-l-[3px] border-conflict bg-conflict-soft px-3 py-2">
            Predicted to find {c.zoneName} full on arrival, expected wait about <span className="data font-semibold">{roughMin(c.waitS)}</span>. The suggestion is in Conflicts.
          </p>
        )}
      </>
    );
  } else if (selected.kind === 'zone') {
    const z = st.zones[selected.id];
    if (!z) return null;
    const coming = approaching(st, z.zoneId);
    kicker = 'Loading zone';
    title = z.name;
    body = (
      <>
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <Bays capacity={z.capacity} now={z.vansNow} expected={Math.max(z.vansNow, z.peak10m)} label={`${z.vansNow} parked now, up to ${z.peak10m} expected in 10 minutes, ${z.capacity} bays`} />
          <span className="text-ink-3"><span className="data">{z.capacity}</span> {z.capacity === 1 ? 'bay' : 'bays'}</span>
        </p>
        <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
          <dt className="text-ink-3">Parked now</dt><dd className="data">{z.vansNow}/{z.capacity}</dd>
          <dt className="text-ink-3">Expected in 10 min</dt><dd className="data">{z.peak10m}/{z.capacity} at most</dd>
          <dt className="text-ink-3">Stops, last 15 min</dt><dd className="data">{z.arrivals15m}</dd>
          <dt className="text-ink-3">Average stop</dt><dd className="data">{duration(z.avgDwellSec)}</dd>
        </dl>
        <p className="mt-2 text-ink-3">{coming.length ? 'Heading here' : 'No vans heading here.'}</p>
        {coming.length > 0 && (
          <ul className="mt-1 flex flex-col gap-0.5">
            {coming.map((c) => (
              <li key={c.v.vehicleId}>
                <button type="button" onClick={() => onSelect({ kind: 'van', id: c.v.vehicleId })} className="flex w-full items-center gap-2 text-left hover:underline">
                  <VanMark v={c.v} conflict={c.conflict} />
                  <span className={`data font-semibold ${c.conflict ? 'text-conflict' : ''}`}>{c.v.vehicleId}</span>
                  <span className="text-ink-2">arrives in <span className="data">{clock(c.etaS)}</span>{c.conflict && ', conflict'}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {z.coverage === 'low' && <p className="mt-2 text-ink-3">Few stops seen here yet, so the forecast is rough.</p>}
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
      className="absolute right-3 top-3 z-10 w-[300px] border border-line-strong bg-panel text-sm shadow-[0_2px_10px_rgba(23,25,28,0.12)] max-sm:inset-x-3 max-sm:top-auto max-sm:bottom-3 max-sm:w-auto">
      <div className="flex items-start gap-2 border-b border-line px-4 py-3">
        <div className="min-w-0 flex-1">
          <p className="text-xs text-ink-3">{kicker}</p>
          <p className={`text-lg font-semibold ${selected.kind === 'zone' ? '' : 'data'}`}>{title}</p>
        </div>
        <button type="button" onClick={onClose} aria-label="Close details" className="-mr-1 grid size-9 place-items-center text-ink-2 hover:bg-sunk">
          <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden><path d="M3 3l8 8M11 3l-8 8" stroke="currentColor" strokeWidth="1.8" /></svg>
        </button>
      </div>
      <div className="max-h-[50dvh] overflow-y-auto px-4 py-3 max-sm:max-h-[32dvh]">{body}</div>
    </div>
  );
}
