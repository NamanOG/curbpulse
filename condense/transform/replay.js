// runs the generator's fake vans through the engine offline, no kafka.
// handy to sanity check numbers: node replay.js [minutes]
import { VANS } from '../gps-generator/scenario.js';
import { createVan, step, toEvent, toPlan } from '../gps-generator/sim.js';
import { createEngine } from './engine.js';
import { ZONES, IGNORE } from './zones.js';

const minutes = Number(process.argv[2] || 60);
const engine = createEngine(ZONES, { ignore: IGNORE });
const vans = VANS.map((d) => createVan(d));
const counts = {};
const count = (evs) => { for (const ev of evs) counts[ev.type] = (counts[ev.type] || 0) + 1; };
let t = Date.parse('2026-11-28T10:00:00Z');

for (let s = 0; s < minutes * 60; s += 2) {
  t += 2000;
  for (const v of vans) {
    step(v, 2, vans);
    count(engine.process(toEvent(v, new Date(t))));
    for (const p of v.outbox) count(engine.plan(toPlan(p, new Date(t))));
    v.outbox = [];
  }
  if (s % 6 === 0) count(engine.snapshot(t).filter((e) => e.type !== 'zone_state' && e.type !== 'fleet_stats'));
}
console.log('events:', counts);
const snap = engine.snapshot(t);
for (const z of snap.filter((e) => e.type === 'zone_state')) console.log(z.zoneId.padEnd(14), z.pressure.padEnd(6), `now ${z.vansNow}/${z.capacity}`, `peak10 ${z.peak10m}`, `avgDwell ${z.avgDwellSec}s`, `conf ${z.confidence}`, '|', z.suggestion);
console.log(snap.find((e) => e.type === 'fleet_stats'));
