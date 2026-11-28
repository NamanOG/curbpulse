// runs the generator's fake vans through the engine offline, no kafka.
// handy to sanity check numbers: node replay.js [minutes]
import { VANS } from '../gps-generator/scenario.js';
import { createVan, step, toEvent } from '../gps-generator/sim.js';
import { createEngine } from './engine.js';
import { ZONES } from './zones.js';

const minutes = Number(process.argv[2] || 60);
const engine = createEngine(ZONES);
const vans = VANS.map((d) => createVan(d));
const counts = {};
let t = Date.parse('2026-11-28T10:00:00Z');

for (let s = 0; s < minutes * 60; s += 2) {
  t += 2000;
  for (const v of vans) {
    step(v, 2);
    for (const ev of engine.process(toEvent(v, new Date(t)))) counts[ev.type] = (counts[ev.type] || 0) + 1;
  }
}
console.log('events:', counts);
for (const z of engine.snapshot(t)) console.log(z.zoneId.padEnd(14), z.pressure.padEnd(6), `now ${z.vansNow}/${z.capacity}`, `next15 ${z.expectedNext15m}`, `avgDwell ${z.avgDwellSec}s`, `conf ${z.confidence}`, '|', z.suggestion);
