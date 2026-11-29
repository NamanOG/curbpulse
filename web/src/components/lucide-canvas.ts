// draws a lucide icon onto a canvas, for the map's marker images.
// maplibre wants pixels, not svg, so we take the icon's own drawing data from the library and stroke it.
import * as VanIcon from 'lucide-react/icons/van';
import * as CurbIcon from 'lucide-react/icons/map-pin-plus-inside';
import * as ChevronIcon from 'lucide-react/icons/chevron-up';

type Node = [string, Record<string, string>][];
const node = (m: unknown) => (m as { __iconData: { node: Node } }).__iconData.node;
export const VAN = node(VanIcon), CURB = node(CurbIcon), CHEVRON = node(ChevronIcon);

export function strokeIcon(c: CanvasRenderingContext2D, icon: Node, x: number, y: number, size: number, color: string, width = 2) {
  c.save();
  c.translate(x, y);
  c.scale(size / 24, size / 24);
  c.strokeStyle = color; c.lineWidth = width; c.lineCap = 'round'; c.lineJoin = 'round';
  for (const [tag, a] of icon) {
    if (tag === 'path') c.stroke(new Path2D(a.d));
    else if (tag === 'circle') { c.beginPath(); c.arc(+a.cx, +a.cy, +a.r, 0, Math.PI * 2); c.stroke(); }
    else if (tag === 'rect') { c.beginPath(); c.roundRect(+a.x, +a.y, +a.width, +a.height, +(a.rx ?? 0)); c.stroke(); }
    else if (tag === 'line') { c.beginPath(); c.moveTo(+a.x1, +a.y1); c.lineTo(+a.x2, +a.y2); c.stroke(); }
    else if (tag === 'polyline') { const p = a.points.trim().split(/[\s,]+/).map(Number); c.beginPath(); c.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]); c.stroke(); }
  }
  c.restore();
}
