// sends fake van gps to kafka every INTERVAL_MS, plus each van's next stop to the dispatch topic.
// also listens for reroute commands from the dashboard and follows them.
// env: KAFKA_BROKERS, KAFKA_USERNAME, KAFKA_PASSWORD, KAFKA_TOPIC (default glyphcode_telemetry_raw),
//      PLAN_TOPIC (glyphcode_dispatch_plan), COMMANDS_TOPIC (glyphcode_dispatch_commands, empty = off),
//      KAFKA_SASL_MECHANISM (default scram-sha-512), INTERVAL_MS (default 2000),
//      TIME_SCALE (speeds up sim time, default 1), DRY_RUN=1 just prints
import { Kafka, logLevel } from 'kafkajs';
import { VANS } from './scenario.js';
import { createVan, step, toEvent, toPlan, reroute, planOf } from './sim.js';

const env = process.env;
const INTERVAL_MS = Math.max(1000, Number(env.INTERVAL_MS || 2000));
const TIME_SCALE = Number(env.TIME_SCALE || 1);
const TOPIC = env.KAFKA_TOPIC || 'glyphcode_telemetry_raw';
const PLAN_TOPIC = env.PLAN_TOPIC || 'glyphcode_dispatch_plan';
const COMMANDS_TOPIC = env.COMMANDS_TOPIC ?? 'glyphcode_dispatch_commands';
const DRY = env.DRY_RUN === '1';

const vans = VANS.map((d) => createVan(d));
let producer = null;
let ticks = 0;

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
  console.log(`connected, gps to ${TOPIC}, plans to ${PLAN_TOPIC} every ${INTERVAL_MS} ms`);

  if (COMMANDS_TOPIC) {
    const consumer = kafka.consumer({ groupId: env.GROUP_ID || 'glyphcode_curbpulse_generator' });
    await consumer.connect();
    await consumer.subscribe({ topic: COMMANDS_TOPIC, fromBeginning: false });
    await consumer.run({ eachMessage: async ({ message }) => {
      let cmd; try { cmd = JSON.parse(message.value.toString()); } catch { return; }
      const v = vans.find((x) => x.id === cmd.vehicleId);
      if (cmd.type === 'reroute' && v && reroute(v, cmd.toStopId)) console.log(`${v.id} rerouted to ${cmd.toStopId}`);
    } });
    console.log(`following commands on ${COMMANDS_TOPIC}`);
  }
}

async function tick() {
  const dtS = (INTERVAL_MS / 1000) * TIME_SCALE;
  const now = new Date();
  ticks++;
  const gps = vans.map((v) => { step(v, dtS, vans); const e = toEvent(v, now); return { key: e.deviceId, value: JSON.stringify(e) }; });
  // plans: whatever changed this tick, plus everyone once a minute so a restarted transform catches up
  const resendAll = ticks % Math.max(1, Math.round(60000 / INTERVAL_MS)) === 1;
  const plans = vans.flatMap((v) => { const p = resendAll ? [planOf(v)] : v.outbox; v.outbox = []; return p; })
    .map((p) => ({ key: p.deviceId, value: JSON.stringify(toPlan(p, now)) }));
  if (DRY) { [...gps, ...plans].forEach((m) => console.log(m.value)); return; }
  try {
    await producer.sendBatch({ topicMessages: [{ topic: TOPIC, messages: gps }, ...(plans.length ? [{ topic: PLAN_TOPIC, messages: plans }] : [])] });
  } catch (err) { console.error('send failed, will retry next tick:', err.message); }
}

if (!DRY) {
  for (const k of ['KAFKA_BROKERS', 'KAFKA_USERNAME', 'KAFKA_PASSWORD']) if (!env[k]) { console.error(`missing ${k}`); process.exit(1); }
  await connect();
}
setInterval(tick, INTERVAL_MS);
const stop = async () => { if (producer) await producer.disconnect(); process.exit(0); };
process.on('SIGTERM', stop); process.on('SIGINT', stop);
