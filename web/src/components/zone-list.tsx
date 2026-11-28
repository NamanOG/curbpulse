import type { Spot, ZoneState } from '@/lib/types';
import { duration } from '@/lib/format';

const LABEL = { low: 'Room', medium: 'Filling', full: 'Full', high: 'Over capacity soon' } as const;
const TONE = { low: 'text-ok', medium: 'text-ok', full: 'text-busy', high: 'text-clash' } as const;

export function ZoneList({ zones, spots }: { zones: ZoneState[]; spots: Spot[] }) {
  const order = { high: 0, full: 1, medium: 2, low: 3 };
  const list = [...zones].sort((a, b) => order[a.pressure] - order[b.pressure] || a.name.localeCompare(b.name));
  return (
    <section aria-labelledby="zones-h" className="border-t border-line px-5 pb-3 pt-4">
      <h2 id="zones-h" className="label mb-1">Loading zones</h2>
      <ul className="divide-y divide-line">
        {list.map((z) => (
          <li key={z.zoneId} className="py-3" title={`Average stop ${duration(z.avgDwellSec)}. ${z.coverage === 'low' ? 'Few stops seen yet, so treat predictions loosely.' : `${Math.round(z.confidence * 100)}% confidence.`}`}>
            <div className="flex items-baseline gap-2">
              <span className="text-[14px] font-medium">{z.name}</span>
              <span className={`text-[12px] ${TONE[z.pressure]}`}>{LABEL[z.pressure]}</span>
              <span className="num ml-auto text-[13px]">{z.vansNow}<span className="text-ink-3">/{z.capacity}</span></span>
            </div>
            <Kerb capacity={z.capacity} now={z.vansNow} peak={z.peak10m} />
          </li>
        ))}
        {spots.map((s) => (
          <li key={s.spotId} className="flex items-baseline gap-2 py-3">
            <span className="text-[14px] font-medium">Unmapped curb</span>
            <span className="text-[12px] text-found">Found</span>
            <span className="ml-auto text-[12px] text-ink-3"><span className="num text-ink">{s.vans}</span> vans stopped here</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

// one block per space. dark = parked now, hatched = expected in the next 10 min, red = more vans than spaces
function Kerb({ capacity, now, peak }: { capacity: number; now: number; peak: number }) {
  const total = Math.max(capacity, now, peak);
  return (
    <div className="mt-2 flex gap-1" role="img" aria-label={`${now} of ${capacity} spaces taken, up to ${peak} expected in 10 minutes`}>
      {Array.from({ length: total }, (_, i) => {
        const over = i >= capacity;
        const cls = i < now ? (over ? 'bg-clash' : 'bg-ink') : i < peak ? (over ? 'bg-clash/25' : 'soon-stripes bg-sunk') : 'bg-sunk';
        return <span key={i} className={`block h-1.5 flex-1 rounded-full transition-colors duration-300 ${cls}`} />;
      })}
    </div>
  );
}
