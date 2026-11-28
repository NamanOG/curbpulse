// same simulated shift twice, same random seed: once with nobody acting on alerts,
// once with every swap / reroute suggestion followed. prints the difference.
// it's a simulation, so the numbers are only as good as the sim. good for a rough idea.
//   node scripts/impact.mjs [hours] [seed]
import { VANS } from '../condense/gps-generator/scenario.js';
import { createVan, step, toEvent, toPlan, reroute } from '../condense/gps-generator/sim.js';
import { createEngine } from '../condense/transform/engine.js';
import { ZONES, IGNORE } from '../condense/transform/zones.js';

const hours = Number(process.argv[2] || 3);
const seed = Number(process.argv[3] || 7);

// small seeded random so both runs see the same traffic
function rng(s) { return () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; }; }

function run(follow) {
  const r = rng(seed);
  const engine = createEngine(ZONES, { ignore: IGNORE });
  const vans = VANS.map((d) => createVan(d, r));
  let t = Date.parse('2026-11-28T09:00:00Z');
  let drops = 0;
  for (let s = 0; s < hours * 3600; s += 2) {
    t += 2000;
    for (const v of vans) {
      const before = v.mode;
      step(v, 2, vans, r);
      if (before !== 'dwell' && v.mode === 'dwell' && v.at !== 'depot') drops++;
      engine.process(toEvent(v, new Date(t)));
      for (const p of v.outbox) engine.plan(toPlan(p, new Date(t)));
      v.outbox = [];
    }
    if (s % 6 === 0) {
      for (const e of engine.snapshot(t)) {
        if (follow && e.type === 'clash_predicted' && e.to && e.action !== 'hold') {
          const v = vans.find((x) => x.id === e.vehicleId);
          if (reroute(v, e.to.stopId)) for (const p of v.outbox.splice(0)) engine.plan(toPlan(p, new Date(t)));
        }
      }
    }
  }
  const st = engine.snapshot(t).find((e) => e.type === 'fleet_stats');
  return { ...st, drops };
}

const off = run(false), on = run(true);
const m = (s) => Math.round(s / 60);
console.log(`${hours} h shift, ${VANS.length} vans, seed ${seed}\n`);
console.log('                      alerts ignored   alerts followed');
console.log(`circling for space    ${String(m(off.circlingS)).padStart(8)} min   ${String(m(on.circlingS)).padStart(8)} min`);
console.log(`double parked         ${String(m(off.doubleParkedS)).padStart(8)} min   ${String(m(on.doubleParkedS)).padStart(8)} min`);
console.log(`total lost at curb    ${String(m(off.wastedS)).padStart(8)} min   ${String(m(on.wastedS)).padStart(8)} min`);
console.log(`drops completed       ${String(off.drops).padStart(8)}       ${String(on.drops).padStart(8)}`);
console.log(`\ncurb time cut by ${Math.round((1 - on.wastedS / off.wastedS) * 100)}%`);
