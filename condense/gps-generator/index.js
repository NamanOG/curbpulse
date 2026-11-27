// sends fake van gps to kafka every INTERVAL_MS
// env: KAFKA_BROKERS, KAFKA_USERNAME, KAFKA_PASSWORD, KAFKA_TOPIC (default glyphcode_telemetry_raw),
//      KAFKA_SASL_MECHANISM (default scram-sha-512), INTERVAL_MS (default 2000),
//      TIME_SCALE (speeds up sim time, default 1), DRY_RUN=1 just prints
import { Kafka, logLevel } from 'kafkajs';
import { VANS } from './scenario.js';
import { createVan, step, toEvent } from './sim.js';

const env = process.env;
const INTERVAL_MS = Math.max(1000, Number(env.INTERVAL_MS || 2000));
const TIME_SCALE = Number(env.TIME_SCALE || 1);
const TOPIC = env.KAFKA_TOPIC || 'glyphcode_telemetry_raw';
const DRY = env.DRY_RUN === '1';

const vans = VANS.map((d) => createVan(d));
let producer = null;

async function connect() {
  const kafka = new Kafka({
    clientId: 'glyphcode_gps_generator',
    brokers: env.KAFKA_BROKERS.split(','),
    ssl: env.KAFKA_SSL === '1',
    sasl: { mechanism: env.KAFKA_SASL_MECHANISM || 'scram-sha-512', username: env.KAFKA_USERNAME, password: env.KAFKA_PASSWORD },
    logLevel: logLevel.WARN,
    retry: { retries: 10 },
  });
  producer = kafka.producer({ allowAutoTopicCreation: false });
  await producer.connect();
  console.log(`connected, producing to ${TOPIC} every ${INTERVAL_MS} ms`);
}

async function tick() {
  const dtS = (INTERVAL_MS / 1000) * TIME_SCALE;
  const now = new Date();
  const msgs = vans.map((v) => { step(v, dtS); const e = toEvent(v, now); return { key: e.deviceId, value: JSON.stringify(e) }; });
  if (DRY) { msgs.forEach((m) => console.log(m.value)); return; }
  try { await producer.send({ topic: TOPIC, messages: msgs }); }
  catch (err) { console.error('send failed, will retry next tick:', err.message); }
}

if (!DRY) {
  for (const k of ['KAFKA_BROKERS', 'KAFKA_USERNAME', 'KAFKA_PASSWORD']) if (!env[k]) { console.error(`missing ${k}`); process.exit(1); }
  await connect();
}
setInterval(tick, INTERVAL_MS);
const stop = async () => { if (producer) await producer.disconnect(); process.exit(0); };
process.on('SIGTERM', stop); process.on('SIGINT', stop);
