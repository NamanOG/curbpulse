// the same street graph the fake vans drive on (condense/gps-generator/roads.js), so the lines the map
// draws follow the roads the vans actually take. road data © OpenStreetMap contributors, ODbL 1.0.
// coordinates here are [lat, lon] like the generator; the map flips them to [lon, lat].
import G from './roads.json';

type P = [number, number];
const N = G.nodes as P[];
const kx = 111320 * Math.cos((12.978 * Math.PI) / 180), ky = 111320; // metres per degree here
const len = (a: P, b: P) => Math.hypot((a[0] - b[0]) * ky, (a[1] - b[1]) * kx);

const adj: [number, number][][] = N.map(() => []);
const segs: [number, number, boolean][] = []; // [a, b, oneway]
for (const [a, b, ow] of G.edges as number[][]) {
  const d = len(N[a], N[b]);
  adj[a].push([b, d]);
  if (!ow) adj[b].push([a, d]);
  segs.push([a, b, !!ow]);
}

// nearest point on any street
type Snap = { a: number; b: number; ow: boolean; t: number; d: number; p: P };
export function snap(lat: number, lon: number): Snap {
  let best: Snap | null = null;
  for (const [a, b, ow] of segs) {
    const A = N[a], B = N[b];
    const ax = (B[1] - A[1]) * kx, ay = (B[0] - A[0]) * ky;
    const px = (lon - A[1]) * kx, py = (lat - A[0]) * ky;
    const L = ax * ax + ay * ay;
    const t = L ? Math.max(0, Math.min(1, (px * ax + py * ay) / L)) : 0;
    const d = Math.hypot(px - ax * t, py - ay * t);
    if (!best || d < best.d) best = { a, b, ow, t, d, p: [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t] };
  }
  return best!;
}

// dijkstra from several start nodes (each with a cost already paid)
function shortest(starts: [number, number][]) {
  const dist = new Float64Array(N.length).fill(Infinity), prev = new Int32Array(N.length).fill(-1);
  const heap: [number, number][] = [];
  const push = (n: number, d: number) => { heap.push([d, n]); let i = heap.length - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
  const pop = () => { const top = heap[0], last = heap.pop()!; if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = i * 2 + 1, r = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
  for (const [n, d] of starts) if (d < dist[n]) { dist[n] = d; push(n, d); }
  while (heap.length) {
    const [d, n] = pop();
    if (d > dist[n]) continue;
    for (const [m, w] of adj[n]) if (d + w < dist[m]) { dist[m] = d + w; prev[m] = n; push(m, d + w); }
  }
  return { dist, prev };
}

const cache = new Map<string, P[]>();
// streets from (lat, lon) to (lat, lon). starts and ends at the given points, so the last leg is a
// short pull in from the kerb when a stop sits a few metres off the road (a forecourt, a lay-by)
export function route(from: { lat: number; lon: number }, to: { lat: number; lon: number }): P[] {
  const s = snap(from.lat, from.lon), e = snap(to.lat, to.lon);
  const key = `${s.a}-${s.b}-${s.t.toFixed(2)}|${e.a}-${e.b}-${e.t.toFixed(2)}`;
  let mid: P[] | undefined = cache.get(key);
  if (!mid) {
    const L = len(N[s.a], N[s.b]);
    // same street piece and already pointing the right way: no need to go round
    if (s.a === e.a && s.b === e.b && (e.t >= s.t || !s.ow)) mid = [];
    else {
      const starts: [number, number][] = [[s.b, (1 - s.t) * L]];
      if (!s.ow) starts.push([s.a, s.t * L]);
      const { dist, prev } = shortest(starts);
      const EL = len(N[e.a], N[e.b]);
      const ends: [number, number][] = [[e.a, dist[e.a] + e.t * EL]];
      if (!e.ow) ends.push([e.b, dist[e.b] + (1 - e.t) * EL]);
      const [end] = ends.sort((x, y) => x[1] - y[1])[0];
      mid = [];
      for (let n = end; n !== -1; n = prev[n]) mid.push(N[n]);
      mid.reverse();
    }
    if (cache.size > 5000) cache.clear();
    cache.set(key, mid);
  }
  const pts: P[] = [[from.lat, from.lon], s.p, ...mid, e.p, [to.lat, to.lon]];
  return pts.filter((p, i) => i === 0 || len(p, pts[i - 1]) > 0.5);
}

export const pathLen = (pts: P[]) => pts.reduce((m, p, i) => (i ? m + len(p, pts[i - 1]) : 0), 0);

// walk dM metres along pts from the start. returns where you end up and what's left of the path
export function advance(pts: P[], dM: number): { here: P; rest: P[]; done: boolean } {
  let left = dM;
  for (let i = 1; i < pts.length; i++) {
    const d = len(pts[i - 1], pts[i]);
    if (left < d) {
      const f = left / d, a = pts[i - 1], b = pts[i];
      const here: P = [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
      return { here, rest: [here, ...pts.slice(i)], done: false };
    }
    left -= d;
  }
  return { here: pts[pts.length - 1], rest: [pts[pts.length - 1]], done: true };
}

