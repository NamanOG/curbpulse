'use client';
import type { State } from '@/lib/store';
import { curbPlace, curbs, type Selection } from '@/lib/derive';
import { duration } from '@/lib/format';
import { Row, Section } from './section';

export function Curbs({ st, selected, onSelect }: { st: State; selected: Selection; onSelect: (s: Selection) => void }) {
  const list = curbs(st);
  return (
    <Section id="curbs" title="Discovered curbs" count={list.length}
      note="Places outside any mapped zone where 2 or more vans stopped for over 90 seconds. Worth checking if they should be a loading zone.">
      {list.length === 0 ? (
        <p className="text-sm text-ink-3">None yet. The vans haven&apos;t agreed on anywhere new.</p>
      ) : (
        <ul>
          {list.map((c) => (
            <Row key={c.spot.spotId} tone="found" picked={selected?.kind === 'curb' && selected.id === c.spot.spotId}
              onPick={() => onSelect({ kind: 'curb', id: c.spot.spotId })} label={`Curb ${c.n}, ${curbPlace(c)}`}>
              <span className="flex items-center gap-2">
                <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden><path d="M6 0.8 11.2 6 6 11.2 0.8 6Z" fill="var(--found)" /></svg>
                <span className="text-sm font-semibold">Curb {c.n}</span>
                <span className="min-w-0 truncate text-sm text-ink-2">{curbPlace(c)}</span>
              </span>
              <span className="mt-1 block text-xs text-ink-3">
                <span className="data text-ink">{c.spot.stops}</span> stops by <span className="data text-ink">{c.spot.vans}</span> vans · avg stop <span className="data">{duration(c.spot.avgDwellSec)}</span>
              </span>
            </Row>
          ))}
        </ul>
      )}
    </Section>
  );
}
