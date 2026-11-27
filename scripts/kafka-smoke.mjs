// checks that we can reach the condense kafka cluster from outside
// usage: npm i kafkajs dotenv && node scripts/kafka-smoke.mjs   (reads .env.local)
// prints the first 10 messages it finds, then exits
import 'dotenv/config';
import { config } from 'dotenv';
import { Kafka, logLevel } from 'kafkajs';
config({ path: '.env.local' });

const { KAFKA_BROKERS, KAFKA_USERNAME, KAFKA_PASSWORD } = process.env;
const topic = process.env.KAFKA_TOPIC || 'glyphcode_telemetry_raw';
if (!KAFKA_BROKERS || !KAFKA_USERNAME || !KAFKA_PASSWORD) {
  console.error('Set KAFKA_BROKERS, KAFKA_USERNAME, KAFKA_PASSWORD in .env.local'); process.exit(1);
}
const kafka = new Kafka({
  clientId: 'glyphcode_smoke',
  brokers: KAFKA_BROKERS.split(','),
  ssl: false, // cluster is SASL_PLAINTEXT
  sasl: { mechanism: 'scram-sha-512', username: KAFKA_USERNAME, password: KAFKA_PASSWORD },
  logLevel: logLevel.WARN,
  connectionTimeout: 10000,
});
const admin = kafka.admin();
await admin.connect();
const offsets = await admin.fetchTopicOffsets(topic);
console.log('CONNECTED. partition offsets:', offsets.map(o => `${o.partition}:${o.low}-${o.high}`).join(' '));
await admin.disconnect();

const consumer = kafka.consumer({ groupId: `glyphcode_smoke_${Date.now()}` });
await consumer.connect();
await consumer.subscribe({ topic, fromBeginning: true });
let n = 0;
const timer = setTimeout(async () => { console.log(`timeout, got ${n} messages`); await consumer.disconnect(); process.exit(0); }, 30000);
await consumer.run({ eachMessage: async ({ partition, message }) => {
  console.log(JSON.stringify({ partition, offset: message.offset, key: message.key?.toString(), value: message.value?.toString() }));
  if (++n >= 10) { clearTimeout(timer); await consumer.disconnect(); process.exit(0); }
}});
