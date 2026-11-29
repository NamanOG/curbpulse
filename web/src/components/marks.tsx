// the domain marks, all built from lucide icons so the map, the key and the lists match.
//   van: lucide "van" on a blue disc (on its way), a grey rounded square (stopped), red when it may wait
//   discovered curb: lucide "map-pin-plus-inside" in magenta
//   loading zone: a parking "P" square, green = a bay free, amber = full, red = a van may wait
// the container shape is the only thing we add, the drawing inside is always the library's.
import { MapPinPlusInside, Van } from 'lucide-react';

export function VanBadge({ stopped = false, conflict = false, size = 22 }: { stopped?: boolean; conflict?: boolean; size?: number }) {
  return (
    <span aria-hidden style={{ width: size, height: size }}
      className={`grid shrink-0 place-items-center ${stopped ? 'rounded-[20%]' : 'rounded-full'} ${conflict ? 'bg-conflict text-white ring-2 ring-conflict/35 ring-offset-1 ring-offset-panel' : stopped ? 'bg-ink-3 text-white' : 'bg-move text-white'}`}>
      <Van size={Math.round(size * 0.62)} strokeWidth={2.25} />
    </span>
  );
}

export function ZonePin({ tone, size = 18 }: { tone: 'free' | 'full' | 'wait'; size?: number }) {
  const bg = tone === 'free' ? 'bg-free' : tone === 'full' ? 'bg-busy' : 'bg-conflict';
  return (
    <span aria-hidden style={{ width: size, height: size, fontSize: Math.round(size * 0.66) }}
      className={`grid shrink-0 place-items-center rounded-[28%] font-bold leading-none text-panel ${bg}`}>P</span>
  );
}

export const CurbMark = ({ size = 16 }: { size?: number }) => <MapPinPlusInside size={size} strokeWidth={2} aria-hidden className="shrink-0 text-found" />;
