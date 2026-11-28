import type { Spot, ZoneState } from '@/lib/types';
import { duration } from '@/lib/format';

const LABEL = { low: 'room', medium: 'filling up', full: 'full soon', high: 'over capacity soon' } as const;
const TONE = { low: 'text-ok', medium: 'text-ok', full: 'text-busy', high: 'text-clash' } as const;

export function ZoneList({ zones, spots }: { zones: ZoneState[]; spots: Spot[] }) {
  const order = { high: 0, full: 1, medium: 2, low: 3 };
  const list = [...zones].sort((a, b) => order[a.pressure] - order[b.pressure] || a.name.localeCompare(b.name));
  return (
    <section aria-labelledby="zones-h" className="border-t border-rule px-5 pb-4 pt-5">
      <h2 id="zones-h" className="serif text-[24px] leading-none">The kerb</h2>
      <p className="mb-2 mt-1 text-[12.5px] text-cream-3">One block per bay. Solid is parked now, striped is on its way.</p>
      <ul className="divide-y divide-rule">
        {list.map((z) => (
          <li key={z.zoneId} className="py-3" title={`Average stop ${duration(z.avgDwellSec)}. ${z.coverage === 'low' ? 'Few stops seen yet, so treat predictions loosely.' : `${Math.round(z.confidence * 100)}% confidence.`}`}>
            <div className="flex items-baseline gap-2">
              <span className="text-[14.5px] font-semibold">{z.name}</span>
              <span className={`text-[12px] ${TONE[z.pressure]}`}>{LABEL[z.pressure]}</span>
              <span className="num ml-auto text-[13px]">{z.vansNow}<span className="text-cream-3">/{z.capacity}</span></span>
            </div>
            <Bays capacity={z.capacity} now={z.vansNow} peak={z.peak10m} />
          </li>
        ))}
        {spots.map((s) => (
          <li key={s.spotId} className="flex items-baseline gap-2 py-3">
            <span className="text-[14.5px] font-semibold">Unmarked curb</span>
            <span className="text-[12px] text-found">found by the vans</span>
            <span className="ml-auto text-[12px] text-cream-3"><span className="num text-cream">{s.vans}</span> vans stopped here</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

// one block per bay. yellow = a van parked there now, striped = expected in the next 10 min, red = more vans than bays
function Bays({ capacity, now, peak }: { capacity: number; now: number; peak: number }) {
  const total = Math.max(capacity, now, peak);
  return (
    <div className="mt-2 flex gap-1.5" role="img" aria-label={`${now} of ${capacity} bays taken, up to ${peak} expected in 10 minutes`}>
      {Array.from({ length: total }, (_, i) => {
        const over = i >= capacity;
        const cls = i < now ? (over ? 'bg-clash' : 'bg-kerb') : i < peak ? (over ? 'bg-clash/30' : 'soon-stripes bg-night-3') : 'bg-night-3';
        return <span key={i} className={`block h-2 flex-1 rounded-[2px] transition-colors duration-500 ${cls}`} />;
      })}
    </div>
  );
}
