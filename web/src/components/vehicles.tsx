'use client';
import type { State } from '@/lib/store';
import type { Van } from '@/lib/types';
import { isStopped, vanState, type Selection, type VanState } from '@/lib/derive';
import { clock } from '@/lib/format';
import { Row, Section } from './section';

export function vanLine(s: VanState) {
  switch (s.kind) {
    case 'conflict': return <>Conflict at {s.zone}</>;
    case 'in-zone': return <>Parked at {s.zone}</>;
    case 'heading': return <>To {s.zone}{s.etaS != null && <>, arrives in <span className="data">{clock(s.etaS)}</span></>}</>;
    case 'stopped': return <>Stopped, outside any zone</>;
    default: return <>Moving</>;
  }
}

export function VanMark({ v, conflict }: { v: Van; conflict: boolean }) {
  const c = conflict ? 'var(--conflict)' : 'var(--ink)';
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden className="shrink-0">
      {isStopped(v) ? <rect x="2.5" y="2.5" width="9" height="9" fill={c} /> : <circle cx="7" cy="7" r="4.5" fill={c} />}
    </svg>
  );
}

export function Vehicles({ st, selected, onSelect }: { st: State; selected: Selection; onSelect: (s: Selection) => void }) {
  const vans = Object.values(st.vans).sort((a, b) => a.vehicleId.localeCompare(b.vehicleId));
  const stopped = vans.filter(isStopped).length;
  return (
    <Section id="vehicles" title="Vehicles" count={vans.length}
      note={vans.length ? <><span className="data">{vans.length - stopped}</span> moving, <span className="data">{stopped}</span> stopped. Circle is moving, square is stopped.</> : null}>
      {vans.length === 0 ? <p className="text-sm text-ink-3">No positions yet.</p> : (
        <ul>
          {vans.map((v) => {
            const s = vanState(st, v);
            return (
              <Row key={v.vehicleId} picked={selected?.kind === 'van' && selected.id === v.vehicleId}
                onPick={() => onSelect({ kind: 'van', id: v.vehicleId })} tone={s.kind === 'conflict' ? 'conflict' : undefined}
                label={`${v.vehicleId}, ${Math.round(v.speed)} km/h`}>
                <span className="flex items-center gap-2.5 text-sm">
                  <VanMark v={v} conflict={s.kind === 'conflict'} />
                  <span className={`data w-[64px] shrink-0 font-semibold ${s.kind === 'conflict' ? 'text-conflict' : ''}`}>{v.vehicleId}</span>
                  <span className="min-w-0 flex-1 text-ink-2">{vanLine(s)}</span>
                  <span className="data shrink-0 text-xs text-ink-3">{Math.round(v.speed)} km/h</span>
                </span>
              </Row>
            );
          })}
        </ul>
      )}
    </Section>
  );
}
