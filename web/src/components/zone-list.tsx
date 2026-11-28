import type { ZoneState } from '@/lib/types';
import { duration } from '@/lib/format';

const LABEL = { low: 'room', medium: 'filling up', full: 'full', high: 'over capacity soon' } as const;
const DOT = { low: 'bg-ok', medium: 'bg-ok/60', full: 'bg-busy', high: 'bg-clash' } as const;

export function ZoneList({ zones }: { zones: ZoneState[] }) {
  const order = { high: 0, full: 1, medium: 2, low: 3 };
  const list = [...zones].sort((a, b) => order[a.pressure] - order[b.pressure] || a.name.localeCompare(b.name));
  return (
    <section aria-labelledby="zones-h" className="border-b border-line px-4 py-3">
      <h2 id="zones-h" className="mb-2 text-[13px] font-semibold">Loading zones</h2>
      <ul className="divide-y divide-line">
        {list.map((z) => (
          <li key={z.zoneId} className="py-2.5">
            <div className="flex items-baseline gap-2">
              <span aria-hidden className={`block size-2 translate-y-[-1px] rounded-full ${DOT[z.pressure]}`} />
              <span className="text-[13px] font-medium">{z.name}</span>
              <span className="text-[11.5px] text-fg-subtle">{LABEL[z.pressure]}</span>
              <span className="num ml-auto text-[12px] text-fg-muted">{z.vansNow}/{z.capacity}</span>
            </div>
            <Kerb capacity={z.capacity} now={z.vansNow} peak={z.peak10m} />
            <div className="mt-1.5 flex gap-3 text-[11px] text-fg-subtle">
              <span>next 10 min: up to <span className="num text-fg-muted">{z.peak10m}</span></span>
              <span>avg stop <span className="num text-fg-muted">{duration(z.avgDwellSec)}</span></span>
              <span className="ml-auto">{z.coverage === 'low' ? 'few stops seen yet' : `${Math.round(z.confidence * 100)}% sure`}</span>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

// a strip of kerb, one block per space. solid = a van is parked there, striped = predicted in the next 10 min,
// red blocks past the end = more vans than spaces.
function Kerb({ capacity, now, peak }: { capacity: number; now: number; peak: number }) {
  const total = Math.max(capacity, now, peak);
  return (
    <div className="mt-1.5 flex gap-[3px]" role="img" aria-label={`${now} of ${capacity} spaces taken now, up to ${peak} expected in 10 minutes`}>
      {Array.from({ length: total }, (_, i) => {
        const over = i >= capacity;
        const cls = i < now ? (over ? 'bg-clash' : 'bg-fg/85') : i < peak ? (over ? 'bg-clash/40 outline outline-1 outline-clash' : 'kerb-stripes opacity-80') : 'bg-line';
        return <span key={i} className={`block h-2 flex-1 rounded-[2px] ${cls}`} />;
      })}
    </div>
  );
}
