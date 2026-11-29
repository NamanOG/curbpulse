// turns an overpass export of central bengaluru roads into the small street graph the fake vans drive on.
// road data © OpenStreetMap contributors, ODbL 1.0 (https://www.openstreetmap.org/copyright).
//   1. download (bbox 12.965,77.589,12.991,77.613):
//      [out:json];way["highway"~"^(primary|secondary|tertiary|unclassified|residential|primary_link|secondary_link|tertiary_link|living_street|service)$"]["service"!~"parking_aisle|driveway"](12.965,77.589,12.991,77.613);out geom tags;
//   2. node scripts/build-roads.mjs roads-osm.json
// writes condense/gps-generator/roads.json and web/src/lib/roads.json (same file, the map draws routes from it too)
import { readFileSync, writeFileSync } from 'node:fs';
import { DEPOT, STOPS } from '../condense/gps-generator/scenario.js';

const osm = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const DRIVE = /^(primary|secondary|tertiary|unclassified|residential|primary_link|secondary_link|tertiary_link|living_street|service)$/;

const idx = new Map(); // node position -> our index (ways that share a node share its exact position)
const nodes = [];
const edges = [];
for (const w of osm.elements) {
  if (w.type !== 'way' || !DRIVE.test(w.tags?.highway ?? '') || !w.geometry) continue;
  if (w.tags.access === 'private' || w.tags.access === 'no' || w.tags.motor_vehicle === 'no') continue;
  const ow = w.tags.oneway === 'yes' || w.tags.oneway === '1' ? 1 : w.tags.oneway === '-1' ? -1 : 0;
  const ids = w.geometry.map((g) => {
    const id = `${g.lat},${g.lon}`;
    if (!idx.has(id)) { idx.set(id, nodes.length); nodes.push([+g.lat.toFixed(6), +g.lon.toFixed(6)]); }
    return idx.get(id);
  });
  for (let i = 1; i < ids.length; i++) {
    const [a, b] = ow === -1 ? [ids[i], ids[i - 1]] : [ids[i - 1], ids[i]];
    edges.push(ow ? [a, b, 1] : [a, b]);
  }
}

// keep the biggest part where every node can reach every other one (one-way streets respected)
const out = nodes.map(() => []), inn = nodes.map(() => []);
for (const [a, b, ow] of edges) { out[a].push(b); inn[b].push(a); if (!ow) { out[b].push(a); inn[a].push(b); } }
const reach = (start, adj) => { const seen = new Uint8Array(nodes.length); const st = [start]; seen[start] = 1; while (st.length) { const n = st.pop(); for (const m of adj[n]) if (!seen[m]) { seen[m] = 1; st.push(m); } } return seen; };
const dist = (a, b) => Math.hypot((a[0] - b[0]) * 111320, (a[1] - b[1]) * 111320 * Math.cos((a[0] * Math.PI) / 180));
const near = (p) => nodes.reduce((best, n, i) => (dist(n, [p.lat, p.lon]) < dist(nodes[best], [p.lat, p.lon]) ? i : best), 0);
const seed = near(DEPOT);
const f = reach(seed, out), r = reach(seed, inn);
const keep = nodes.map((_, i) => f[i] && r[i]);
const remap = new Map();
const kn = [];
nodes.forEach((n, i) => { if (keep[i]) { remap.set(i, kn.length); kn.push(n); } });
const ke = edges.filter(([a, b]) => keep[a] && keep[b]).map(([a, b, ow]) => (ow ? [remap.get(a), remap.get(b), 1] : [remap.get(a), remap.get(b)]));

const graph = { source: '© OpenStreetMap contributors, ODbL 1.0', nodes: kn, edges: ke };
const json = JSON.stringify(graph);
writeFileSync('condense/gps-generator/roads.json', json);
writeFileSync('web/src/lib/roads.json', json);
console.log(`${kn.length} nodes, ${ke.length} edges (from ${nodes.length}/${edges.length}), ${(json.length / 1024).toFixed(0)} KB`);
for (const s of [DEPOT, ...STOPS]) {
  const best = kn.reduce((m, n) => Math.min(m, dist(n, [s.lat, s.lon])), Infinity);
  console.log(`${s.id.padEnd(14)} nearest road node ${best.toFixed(0)} m`);
}
