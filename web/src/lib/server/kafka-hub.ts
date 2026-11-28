// kafka mode: one consumer for the whole server, reading the events topic and
// fanning out to every open browser. keeps a running picture so new tabs get it straight away.
import { Kafka, logLevel, type Producer } from 'kafkajs';
import { apply, empty, type State } from '../store';
import type { CurbEvent, Snapshot } from '../types';

type Hub = { state: State; listeners: Set<(e: CurbEvent) => void>; producer: Producer; ready: Promise<void> };

const g = globalThis as unknown as { curbHub?: Hub };

function client() {
  const env = process.env;
  for (const k of ['KAFKA_BROKERS', 'KAFKA_USERNAME', 'KAFKA_PASSWORD']) if (!env[k]) throw new Error(`missing ${k}`);
  return new Kafka({
    clientId: 'glyphcode_curbpulse_dashboard',
    brokers: env.KAFKA_BROKERS!.split(','),
    ssl: env.KAFKA_SSL === '1',
    sasl: { mechanism: 'scram-sha-512', username: env.KAFKA_USERNAME!, password: env.KAFKA_PASSWORD! },
    logLevel: logLevel.WARN,
    retry: { retries: 10 },
  });
}

export function hub(): Hub {
  if (g.curbHub) return g.curbHub;
  const kafka = client();
  const consumer = kafka.consumer({ groupId: process.env.GROUP_ID || 'glyphcode_curbpulse_dashboard' });
  const producer = kafka.producer({ allowAutoTopicCreation: false });
  const h: Hub = { state: empty, listeners: new Set(), producer, ready: Promise.resolve() };
  h.ready = (async () => {
    await producer.connect();
    await consumer.connect();
    await consumer.subscribe({ topic: process.env.EVENTS_TOPIC || 'glyphcode_curbpulse_events', fromBeginning: false });
    await consumer.run({
      eachMessage: async ({ message }) => {
        let e: CurbEvent;
        try { e = JSON.parse(message.value!.toString()); } catch { return; }
        h.state = apply(h.state, e);
        for (const l of h.listeners) l(e);
      },
    });
  })();
  g.curbHub = h;
  return h;
}

export function snapshotOf(st: State): Snapshot {
  return { zones: Object.values(st.zones), stats: st.stats, clashes: Object.values(st.clashes), vans: Object.values(st.vans), spots: Object.values(st.spots) };
}
