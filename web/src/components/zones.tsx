'use client';
// every loading zone as its curb strip: who's parked now (seen), who's on the way (guess), who may wait (red)
import type { State } from '@/lib/store';
import { type Selection } from '@/lib/derive';
import { duration } from '@/lib/format';
import { CurbStrip, soon, stripFor } from './curb-strip';
import { Row, Section } from './section';

export function Zones({ st, selected, onSelect }: { st: State; selected: Selection; onSelect: (s: Selection) => void }) {
  const rows = Object.values(st.zones).map((z) => ({ z, s: stripFor(st, z.zoneId) }));
  // trouble first, then the busiest, then by name
  rows.sort((a, b) => b.s.waits.length - a.s.waits.length || (b.s.parked.length + b.s.fits.length) / b.s.cap - (a.s.parked.length + a.s.fits.length) / a.s.cap || a.z.name.localeCompare(b.z.name));
  return (
    <Section id="zones" title="Loading zones" count={rows.length}
      note={<>Solid is parked now. Dashed is on the way. Past the red line may wait.</>}>
      {rows.length === 0 ? (
        <p className="text-sm text-ink-3">Waiting for the first zone update.</p>
      ) : (
        <ul>
          {rows.map(({ z, s }) => {
            const picked = selected?.kind === 'zone' && selected.id === z.zoneId;
            const free = Math.max(0, s.cap - s.parked.length - s.over.length);
            const next = s.waits[0] ?? s.fits[0];
            const status = s.waits.length ? `${s.waits.length} may wait` : s.fits.length ? `${s.fits.length} on the way` : free ? 'Quiet' : 'In use';
            return (
              <Row key={z.zoneId} picked={picked} onPick={() => onSelect({ kind: 'zone', id: z.zoneId })} label={`${z.name}, ${status}`}>
                <span className="flex items-baseline gap-2">
                  <span className="min-w-0 flex-1 truncate text-sm font-semibold">{z.name}</span>
                  <span className={`text-xs ${s.waits.length ? 'font-semibold text-conflict' : 'text-ink-3'}`}>{status}</span>
                </span>
                <span className="mt-2 flex items-center gap-3">
                  <CurbStrip s={s} name={z.name} />
                </span>
                <span className="mt-1.5 block text-xs text-ink-3">
                  {next ? <>Next arrival in <span className="data text-ink-2">{soon(next.etaS)}</span> · </> : null}avg stop <span className="data">{duration(z.avgDwellSec)}</span>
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
