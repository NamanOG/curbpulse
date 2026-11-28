import { MapPin, ShieldCheck, TriangleAlert, ParkingSquare } from 'lucide-react';
import type { LogLine, Spot } from '@/lib/types';
import { duration } from '@/lib/format';

const ICON = { averted: ShieldCheck, clash: TriangleAlert, spot: MapPin, stop: ParkingSquare };
const TONE = { averted: 'text-ok', clash: 'text-clash', spot: 'text-found', stop: 'text-fg-subtle' };

export function Activity({ log, spots }: { log: LogLine[]; spots: Spot[] }) {
  return (
    <>
      {spots.length > 0 && (
        <section aria-labelledby="spots-h" className="border-b border-line px-4 py-3">
          <h2 id="spots-h" className="text-[13px] font-semibold">Curbs nobody mapped</h2>
          <p className="mt-0.5 text-[11.5px] text-fg-subtle">Places where several vans keep stopping for a while. Could become loading zones.</p>
          <ul className="mt-2 flex flex-col gap-1.5">
            {spots.map((s) => (
              <li key={s.spotId} className="flex items-center gap-2 text-[12px]">
                <MapPin aria-hidden className="size-3.5 text-found" />
                <span className="num text-fg-muted">{s.lat.toFixed(4)}, {s.lon.toFixed(4)}</span>
                <span className="ml-auto text-fg-subtle"><span className="num text-fg-muted">{s.vans}</span> vans · <span className="num text-fg-muted">{s.stops}</span> stops · avg {duration(s.avgDwellSec)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <section aria-labelledby="log-h" className="px-4 py-3">
        <h2 id="log-h" className="mb-2 text-[13px] font-semibold">What just happened</h2>
        {log.length === 0 ? <p className="text-[12px] text-fg-subtle">Events show up here as they stream in.</p> : (
          <ol className="flex flex-col gap-1.5">
            {log.slice(0, 14).map((l) => {
              const Icon = ICON[l.kind];
              return (
                <li key={l.id} className="enter flex gap-2 text-[12px] leading-snug">
                  <Icon aria-hidden className={`mt-px size-3.5 shrink-0 ${TONE[l.kind]}`} />
                  <span className={l.kind === 'stop' ? 'text-fg-subtle' : 'text-fg-muted'}>{l.text}</span>
                  <time className="num ml-auto shrink-0 text-[11px] text-fg-subtle">{new Date(l.ts).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: false })}</time>
                </li>
              );
            })}
          </ol>
        )}
      </section>
    </>
  );
}
