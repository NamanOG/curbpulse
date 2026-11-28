// the condense app: raw gps in -> curbpulse events out.
// reads INPUT_TOPIC, runs every message through the engine, writes to OUTPUT_TOPIC.
// every SNAPSHOT_MS it also writes one zone_state per zone.
// also serves the latest state over http (/health, /state, /events as SSE) in case
// the dashboard can't reach kafka directly.
//
// env: KAFKA_BROKERS, KAFKA_USERNAME, KAFKA_PASSWORD, KAFKA_SASL_MECHANISM (default scram-sha-512),
//      INPUT_TOPIC (glyphcode_telemetry_raw), OUTPUT_TOPIC (glyphcode_curbpulse_events),
//      GROUP_ID (glyphcode_curbpulse_transform), SNAPSHOT_MS (5000), PORT (8080), FROM_BEGINNING=1
//
// state lives in memory, so run one copy only. after a restart it rebuilds from whatever
// is still in the topic (30 min retention) if FROM_BEGINNING=1 and the group is new.
import http from 'node:http';
import { Kafka, logLevel } from 'kafkajs';
import { createEngine } from './engine.js';
import { normalize, inArea } from './normalize.js';
import { ZONES } from './zones.js';

const env = process.env;
const IN = env.INPUT_TOPIC || 'glyphcode_telemetry_raw';
const OUT = env.OUTPUT_TOPIC || 'glyphcode_curbpulse_events';
const GROUP = env.GROUP_ID || 'glyphcode_curbpulse_transform';
const SNAPSHOT_MS = Number(env.SNAPSHOT_MS || 5000);
const PORT = Number(env.PORT || 8080);

for (const k of ['KAFKA_BROKERS', 'KAFKA_USERNAME', 'KAFKA_PASSWORD']) if (!env[k]) { console.error(`missing ${k}`); process.exit(1); }

const engine = createEngine(ZONES);
const stats = { in: 0, used: 0, outOfArea: 0, bad: 0, out: 0, startedAt: new Date().toISOString() };
let lastTs = 0;          // newest gps time we've seen, used as "now" for snapshots
let latest = [];         // last zone_state list
const vansSeen = new Map();
const clients = new Set();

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

function push(e) {
  const line = `data: ${JSON.stringify(e)}\n\n`;
  for (const res of clients) res.write(line);
}

async function send(events, keyOf) {
  if (!events.length) return;
  await producer.send({ topic: OUT, messages: events.map((e) => ({ key: keyOf(e), value: JSON.stringify(e) })) });
  stats.out += events.length;
  events.forEach(push);
}

async function onMessage({ message }) {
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
  try { await send(latest, (e) => e.zoneId); } catch (err) { console.error('snapshot send failed:', err.message); }
}

http.createServer((req, res) => {
  res.setHeader('access-control-allow-origin', '*');
  if (req.url === '/health') return res.end(JSON.stringify({ ok: true, ...stats, vans: vansSeen.size }));
  if (req.url === '/state') {
    res.setHeader('content-type', 'application/json');
    const vans = [...engine.vans.values()].map((v) => ({ vehicleId: v.id, zoneId: v.zoneId, lat: v.last?.lat, lon: v.last?.lon, heading: v.heading?.zoneId ?? null }));
    return res.end(JSON.stringify({ zones: latest, vans }));
  }
  if (req.url === '/events') {
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive' });
    res.write(': hi\n\n');
    clients.add(res);
    req.on('close', () => clients.delete(res));
    return;
  }
  res.statusCode = 404; res.end('not found');
}).listen(PORT, () => console.log(`http on ${PORT}`));

await producer.connect();
await consumer.connect();
await consumer.subscribe({ topic: IN, fromBeginning: env.FROM_BEGINNING === '1' });
await consumer.run({ eachMessage: onMessage });
setInterval(snapshotTick, SNAPSHOT_MS);
setInterval(() => console.log(JSON.stringify(stats)), 60_000);
console.log(`reading ${IN}, writing ${OUT}, group ${GROUP}`);

const stop = async () => { await consumer.disconnect().catch(() => {}); await producer.disconnect().catch(() => {}); process.exit(0); };
process.on('SIGTERM', stop); process.on('SIGINT', stop);
