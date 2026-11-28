'use client';
// every loading zone as its bays: what's parked now (seen) and the most expected at once in the next 10 min (guess)
import type { State } from '@/lib/store';
import { approaching, type Selection } from '@/lib/derive';
import { clock, duration } from '@/lib/format';
import { Bays } from './bays';
import { Row, Section } from './section';

export function Zones({ st, selected, onSelect }: { st: State; selected: Selection; onSelect: (s: Selection) => void }) {
  const zones = Object.values(st.zones).sort((a, b) => b.peak10m / b.capacity - a.peak10m / a.capacity || a.name.localeCompare(b.name));
  return (
    <Section id="zones" title="Loading zones" count={zones.length}
      note={<>Solid bays are vans parked now. Dashed bays are the most vans expected at once in the next 10 min.</>}>
      {zones.length === 0 ? (
        <p className="text-sm text-ink-3">Waiting for the first zone update.</p>
      ) : (
        <ul>
          {zones.map((z) => {
            const coming = approaching(st, z.zoneId);
            const over = z.pressure === 'high' ? 'Over capacity expected' : z.pressure === 'full' ? 'Full expected' : null;
            const picked = selected?.kind === 'zone' && selected.id === z.zoneId;
            return (
              <Row key={z.zoneId} picked={picked} onPick={() => onSelect({ kind: 'zone', id: z.zoneId })}
                tone={z.pressure === 'high' ? 'conflict' : undefined}
                label={`${z.name}: ${z.vansNow} of ${z.capacity} bays taken now, up to ${z.peak10m} expected in 10 minutes`}>
                <span className="flex items-baseline gap-2">
                  <span className="min-w-0 flex-1 truncate text-sm font-semibold">{z.name}</span>
                  {over && <span className={`text-xs font-semibold ${z.pressure === 'high' ? 'text-conflict' : 'text-ink-2'}`}>{over}</span>}
                </span>
                <span className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1">
                  <Bays capacity={z.capacity} now={z.vansNow} expected={Math.max(z.vansNow, z.peak10m)} label="" />
                  <span className="text-xs text-ink-3">parked now <span className="data text-ink">{z.vansNow}/{z.capacity}</span></span>
                  <span className="text-xs text-ink-3">expected in 10 min <span className="data text-ink">{z.peak10m}/{z.capacity}</span></span>
                </span>
                <span className="mt-1 block text-xs text-ink-3">
                  {coming.length > 0
                    ? <>Heading here: {coming.slice(0, 3).map((c, i) => <span key={c.v.vehicleId}>{i > 0 && ', '}<span className={`data ${c.conflict ? 'text-conflict' : 'text-ink-2'}`}>{c.v.vehicleId}</span> <span className="data">{clock(c.etaS)}</span></span>)}{coming.length > 3 && ` and ${coming.length - 3} more`}</>
                    : 'No vans heading here'}
                  {' · '}avg stop <span className="data">{duration(z.avgDwellSec)}</span>
                  {z.coverage === 'low' && ' · few stops seen, rough'}
                </span>
              </Row>
            );
          })}
        </ul>
      )}
    </Section>
  );
}
