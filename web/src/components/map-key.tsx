'use client';
// the map key sits at the top left of the map, open the first time so nobody has to hunt for it.
// every mark in it is the one on the map: the same lucide van and pin, the same curb strip.
import { Info, X } from 'lucide-react';
import { useFlag } from '@/lib/theme';
import { CurbStrip, type Strip } from './curb-strip';
import { CurbMark, VanBadge } from './marks';

const Item = ({ mark, children }: { mark: React.ReactNode; children: React.ReactNode }) => (
  <li className="flex items-start gap-3"><span className="grid min-h-6 w-8 shrink-0 place-items-center" aria-hidden>{mark}</span><span className="pt-0.5">{children}</span></li>
);

const Line = ({ color, width = 2, casing = false }: { color: string; width?: number; casing?: boolean }) => (
  <svg width="28" height="8" aria-hidden>
    {casing && <path d="M1 4h26" stroke="var(--panel)" strokeWidth={width + 3} />}
    <path d="M1 4h26" stroke={color} strokeWidth={width} strokeDasharray="4 3" />
  </svg>
);

// a made-up zone for the key: 2 bays, 1 van in one, 1 on the way that gets a bay, 1 that may wait
const SAMPLE: Strip = { cap: 2, parked: [{ id: 'VAN-06', leavesS: 0 }], over: [], fits: [{ id: 'VAN-02', etaS: 60 }], waits: [{ id: 'VAN-01', etaS: 90, waitS: 120 }] };

export function MapKey({ wide }: { wide: boolean }) {
  // closed at first so it never hides a van; the button sits where people look first. remembered per screen size
  const [open, setOpen] = useFlag(wide ? 'curbpulse-key-open' : 'curbpulse-key-open-phone', false);
  return (
    <div className="pointer-events-none absolute inset-3 right-auto z-10 flex max-w-[calc(100%-24px)] flex-col items-start text-sm">
      {open ? (
        <div id="map-key" className="lift pointer-events-auto flex max-h-full w-[300px] max-w-full flex-col overflow-hidden rounded-2xl border border-line bg-panel">
          <div className="flex items-center justify-between py-1.5 pl-4 pr-1.5">
            <p className="font-semibold">Map key</p>
            <button type="button" onClick={() => setOpen(false)} aria-label="Hide map key" aria-expanded aria-controls="map-key"
              className="grid size-10 place-items-center rounded-lg text-ink-2 hover:bg-sunk hover:text-ink">
              <X size={16} strokeWidth={1.75} aria-hidden />
            </button>
          </div>
          <div className="scroll-thin min-h-0 flex-1 overflow-y-auto px-4 pb-4 text-ink-2">
            <p className="text-xs font-semibold text-ink-3">On the map</p>
            <ul className="mt-2 flex flex-col gap-2">
              <Item mark={<VanBadge />}>Van moving. A small arrow shows which way.</Item>
              <Item mark={<VanBadge stopped />}>Van stopped outside a zone</Item>
              <Item mark={<VanBadge conflict />}>Van predicted to wait at its next zone</Item>
              <Item mark={<CurbMark size={20} />}>Discovered curb: vans keep stopping here, outside any mapped zone</Item>
            </ul>
            <p className="mt-4 text-xs font-semibold text-ink-3">Loading zones</p>
            <div className="mt-2 rounded-xl bg-sunk px-3 py-2.5">
              <CurbStrip s={SAMPLE} name="Example zone" size="md" />
              <ul className="mt-2 flex flex-col gap-1 text-xs">
                <li><b className="font-semibold text-ink">Yellow bar:</b> the curb. Each box after it is one bay.</li>
                <li><b className="font-semibold text-ink">Filled:</b> a van seen parked there now.</li>
                <li><b className="font-semibold text-ink">Empty outline:</b> no van seen. Not a promise the bay is free.</li>
                <li><b className="font-semibold text-ink">Grey dashed:</b> a van on its way that should get a bay.</li>
                <li><b className="font-semibold text-conflict">Red dashed, after the red line:</b> on its way, predicted to wait.</li>
                <li><b className="font-semibold text-ink">Under a box:</b> parked, no van, or how soon that van arrives.</li>
              </ul>
            </div>
            <p className="mt-4 text-xs font-semibold text-ink-3">Lines</p>
            <ul className="mt-2 flex flex-col gap-2">
              <Item mark={<Line color="var(--ink-3)" width={1.5} />}>Where a van is heading</Item>
              <Item mark={<Line color="var(--conflict)" />}>Heading into a zone that may be full</Item>
              <Item mark={<Line color="var(--ink)" width={3} casing />}>Our suggested move, if you send it</Item>
            </ul>
          </div>
        </div>
      ) : (
        <button type="button" onClick={() => setOpen(true)} aria-expanded={false} aria-controls="map-key"
          className="lift pointer-events-auto flex h-10 items-center gap-1.5 rounded-lg border border-line bg-panel px-3 font-semibold hover:bg-sunk">
          <Info size={16} strokeWidth={1.75} aria-hidden /> Map key
        </button>
      )}
    </div>
  );
}
