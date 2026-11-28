// runs the fake vans and the curbpulse engine together on one machine, no kafka.
// serves the same http api as the condense transform, so the dashboard works against it too.
// for building the ui, and as a backup if the shared cluster is down during judging.
//   node scripts/local-demo.mjs          (TIME_SCALE=3 PORT=8080 by default)
import { VANS } from '../condense/gps-generator/scenario.js';
import { createVan, step, toEvent, toPlan, reroute, planOf } from '../condense/gps-generator/sim.js';
import { createEngine } from '../condense/transform/engine.js';
import { ZONES, IGNORE } from '../condense/transform/zones.js';
import { createServer } from '../condense/transform/server.js';

const TICK_MS = 2000;
const TIME_SCALE = Number(process.env.TIME_SCALE || 3);
const PORT = Number(process.env.PORT || 8080);
const WARMUP_MIN = Number(process.env.WARMUP_MIN || 20); // sim minutes to run before serving, so the map isn't empty

const engine = createEngine(ZONES, { ignore: IGNORE });
const vans = VANS.map((d) => createVan(d));
const stats = { mode: 'local-demo', ticks: 0, commands: 0, startedAt: new Date().toISOString() };
let latest = [];
let simTime = Date.now() - WARMUP_MIN * 60_000;

const api = createServer({
  engine, stats, latest: () => latest,
  onCommand: async (cmd) => {
    const v = vans.find((x) => x.id === cmd.vehicleId);
    if (!v) throw new Error('unknown van');
    stats.commands++;
    if (reroute(v, cmd.toStopId)) flushPlans(new Date(simTime));
  },
});

function flushPlans(now, all = false) {
  for (const v of vans) {
    const ps = all ? [planOf(v)] : v.outbox;
    v.outbox = [];
    for (const p of ps) engine.plan(toPlan(p, now)).forEach(api.push);
  }
}

function tick(live = true) {
  const dtS = (TICK_MS / 1000) * TIME_SCALE;
  simTime += dtS * 1000;
  const now = new Date(simTime);
  stats.ticks++;
  for (const v of vans) {
    step(v, dtS, vans);
    const out = engine.process(toEvent(v, now));
    if (live) out.forEach(api.push);
  }
  flushPlans(now);
  if (live || stats.ticks % 3 === 0) {
    latest = engine.snapshot(simTime);
    if (live) latest.forEach(api.push);
  }
}

// warm up quietly, then catch up to the wall clock and run live
flushPlans(new Date(simTime), true);
while (simTime < Date.now() - TICK_MS * TIME_SCALE) tick(false);
simTime = Date.now();
api.server.listen(PORT, () => console.log(`local demo on http://localhost:${PORT} (time x${TIME_SCALE})`));
setInterval(tick, TICK_MS);
