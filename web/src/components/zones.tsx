'use client';
// every loading zone in one plain line: how many bays are free now (seen), and who may wait (predicted)
import type { State } from '@/lib/store';
import { type Selection } from '@/lib/derive';
import { duration } from '@/lib/format';
import { soon, stripFor, zoneStatus, ZoneStatusLine } from './curb-strip';
import { Row, Section } from './section';

export function Zones({ st, selected, onSelect }: { st: State; selected: Selection; onSelect: (s: Selection) => void }) {
  const rows = Object.values(st.zones).map((z) => ({ z, s: stripFor(st, z.zoneId) }));
  // trouble first, then the busiest, then by name
  rows.sort((a, b) => b.s.waits.length - a.s.waits.length || (b.s.parked.length + b.s.fits.length) / b.s.cap - (a.s.parked.length + a.s.fits.length) / a.s.cap || a.z.name.localeCompare(b.z.name));
  return (
    <Section id="zones" title="Loading zones" count={rows.length}
      note={<>Free means no van is seen in the bay right now. Waits are predicted from vans on their way.</>}>
      {rows.length === 0 ? (
        <p className="text-sm text-ink-3">Waiting for the first zone update.</p>
      ) : (
        <ul>
          {rows.map(({ z, s }) => {
            const picked = selected?.kind === 'zone' && selected.id === z.zoneId;
            const next = [...s.fits, ...s.waits].sort((a, b) => a.etaS - b.etaS)[0];
            const status = zoneStatus(s).headline;
            return (
              <Row key={z.zoneId} picked={picked} onPick={() => onSelect({ kind: 'zone', id: z.zoneId })} label={`${z.name}, ${status}`}>
                <span className="block truncate text-sm font-semibold">{z.name}</span>
                <ZoneStatusLine s={s} className="mt-1" />
                <span className="mt-1 block text-xs text-ink-3 empty:hidden">
                  {next ? <>{next.etaS < 15 ? <>Next van arriving now</> : <>Next van in <span className="data text-ink-2">{soon(next.etaS)}</span></>}{z.coverage !== 'low' && ' · '}</> : null}
                  {z.coverage !== 'low' && <>a stop here takes about <span className="data">{duration(z.avgDwellSec)}</span></>}
                </span>
              </Row>
            );
          })}
        </ul>
      )}
    </Section>
  );
}
