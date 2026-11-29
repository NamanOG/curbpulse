// the condense app: raw gps + dispatch plans in -> curbpulse events out.
// reads INPUT_TOPIC, PLAN_TOPIC and COMMANDS_TOPIC (to credit commands sent straight to kafka), runs every message through the engine, writes to OUTPUT_TOPIC.
// it also reads OUTPUT_TOPIC, only to hold back while an older transform is still writing there (handoff.js).
// every SNAPSHOT_MS it also writes zone states, clash alerts and fleet stats.
// serves the latest state over http (/health, /state, /events as SSE, POST /command) so the
// dashboard can work even if it can't reach kafka directly. commands go to COMMANDS_TOPIC.
//
// env: KAFKA_BROKERS, KAFKA_USERNAME, KAFKA_PASSWORD, KAFKA_SASL_MECHANISM (default scram-sha-512),
//      INPUT_TOPIC (glyphcode_telemetry_raw), PLAN_TOPIC (glyphcode_dispatch_plan, empty = off),
//      OUTPUT_TOPIC (glyphcode_curbpulse_events), COMMANDS_TOPIC (glyphcode_dispatch_commands, empty = off),
//      GROUP_ID (glyphcode_curbpulse_transform), SNAPSHOT_MS (5000), PORT (8080), FROM_BEGINNING=1
//
// state lives in memory, so run one copy only. after a restart it rebuilds from whatever
// is still in the topic (30 min retention) if FROM_BEGINNING=1 and the group is new.
import { Kafka, logLevel } from 'kafkajs';
import { createEngine } from './engine.js';
import { normalize, inArea } from './normalize.js';
import { ZONES, IGNORE } from './zones.js';
import { createServer } from './server.js';
import { createHandoff, toRead } from './handoff.js';

const env = process.env;
const IN = env.INPUT_TOPIC || 'glyphcode_telemetry_raw';
const PLAN = env.PLAN_TOPIC ?? 'glyphcode_dispatch_plan';
const OUT = env.OUTPUT_TOPIC || 'glyphcode_curbpulse_events';
const SRC = env.SOURCE_ID || 'curbpulse-transform-v3'; // stamped on every event we write, see handoff.js
const CMD = env.COMMANDS_TOPIC ?? 'glyphcode_dispatch_commands';
const GROUP = env.GROUP_ID || 'glyphcode_curbpulse_transform';
const SNAPSHOT_MS = Number(env.SNAPSHOT_MS || 5000);
const PORT = Number(env.PORT || 8080);

for (const k of ['KAFKA_BROKERS', 'KAFKA_USERNAME', 'KAFKA_PASSWORD']) if (!env[k]) { console.error(`missing ${k}`); process.exit(1); }

const engine = createEngine(ZONES, { ignore: IGNORE });
const handoff = createHandoff({ src: SRC, windowMs: Number(env.HANDOFF_MS || 30_000) });
const stats = { writing: false, held: 0, in: 0, plans: 0, used: 0, outOfArea: 0, bad: 0, out: 0, commands: 0, startedAt: new Date().toISOString() };
let lastTs = 0;          // newest gps time we've seen, used as "now" for snapshots
let latest = [];         // last snapshot
const vansSeen = new Map();
const kafka = new Kafka({
  clientId: 'glyphcode_curbpulse_transform',
  brokers: env.KAFKA_BROKERS.split(','),
  ssl: env.KAFKA_SSL === '1',
  sasl: { mechanism: env.KAFKA_SASL_MECHANISM || 'scram-sha-512', username: env.KAFKA_USERNAME, password: env.KAFKA_PASSWORD },
  logLevel: logLevel.WARN,
  retry: { retries: 10 },
});
const consumer = kafka.consumer({ groupId: GROUP });
const producer = kafka.producer({ allowAutoTopicCreation: false });

const api = createServer({
  engine, stats, latest: () => latest,
  onCommand: CMD ? async (cmd) => { await producer.send({ topic: CMD, messages: [{ key: cmd.vehicleId, value: JSON.stringify(cmd) }] }); stats.commands++; } : null,
});
const push = api.push;

async function send(events, keyOf) {
  if (!events.length) return;
  events.forEach(push); // http always has the latest, even while we hold back from the topic
  // hold back while the old transform still writes, and while we're still replaying old gps (FROM_BEGINNING)
  stats.writing = handoff.writing() && Date.now() - lastTs < 60_000;
  if (!stats.writing) { stats.held += events.length; return; }
  await producer.send({ topic: OUT, messages: events.map((e) => ({ key: keyOf(e), value: JSON.stringify({ ...e, src: SRC }) })) });
  stats.out += events.length;
}

async function onMessage({ topic, partition, message }) {
  if (topic === OUT) {
    let e; try { e = JSON.parse(message.value.toString()); } catch { return; }
    handoff.seen(e, Number(message.timestamp), Date.now(), partition, message.offset);
    return;
  }
  if (topic === CMD) {
    let c; try { c = JSON.parse(message.value.toString()); } catch { stats.bad++; return; }
    await send(engine.commandSeen(c), (e) => e.vehicleId);
    return;
  }
  if (topic === PLAN) {
    stats.plans++;
    let p; try { p = JSON.parse(message.value.toString()); } catch { stats.bad++; return; }
    await send(engine.plan(p), (e) => e.vehicleId);
    return;
  }
  stats.in++;
  let n;
  try { n = normalize(JSON.parse(message.value.toString())); } catch { n = null; }
  if (!n) { stats.bad++; return; }
  if (!inArea(n, ZONES)) { stats.outOfArea++; return; }
  stats.used++;
  const t = Date.parse(n.timestamp);
  if (t > lastTs) lastTs = t;
  vansSeen.set(n.deviceId, n.source);
  await send(engine.process(n), (e) => e.vehicleId);
}

async function snapshotTick() {
  if (!lastTs) return;
  // move time forward with the wall clock if no gps comes in, so stale stops age out
  const now = Math.max(lastTs, Date.now() - 60_000);
  latest = engine.snapshot(now);
  try { await send(latest, (e) => e.zoneId ?? e.vehicleId ?? 'fleet'); } catch (err) { console.error('snapshot send failed:', err.message); }
}

api.server.listen(PORT, () => console.log(`http on ${PORT}`));

await producer.connect();
// how far the output topic goes right now, so we don't write until we've read up to there (handoff.js)
const admin = kafka.admin();
try {
  await admin.connect();
  const high = await admin.fetchTopicOffsets(OUT);
  const [mine] = await admin.fetchOffsets({ groupId: GROUP, topics: [OUT] });
  handoff.behind(toRead(high, mine?.partitions ?? [], env.FROM_BEGINNING === '1'));
} catch (err) {
  // can't tell where the topic ends: stay quiet rather than risk duplicates, /health shows writing:false
  console.error('could not read output topic offsets, not writing to it:', err.message);
} finally { await admin.disconnect().catch(() => {}); }
await consumer.connect();
await consumer.subscribe({ topics: [IN, PLAN, CMD, OUT].filter(Boolean), fromBeginning: env.FROM_BEGINNING === '1' });
await consumer.run({ eachMessage: onMessage });
setInterval(snapshotTick, SNAPSHOT_MS);
setInterval(() => console.log(JSON.stringify(stats)), 60_000);
console.log(`reading ${IN}${PLAN ? ` + ${PLAN}` : ''}${CMD ? ` + ${CMD}` : ''}, writing ${OUT}, group ${GROUP}`);

const stop = async () => { await consumer.disconnect().catch(() => {}); await producer.disconnect().catch(() => {}); process.exit(0); };
process.on('SIGTERM', stop); process.on('SIGINT', stop);
