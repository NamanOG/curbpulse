# Runbook

## Where things are (28 Nov, 1:30 AM)
- Topic `glyphcode_telemetry_raw` exists
- `glyphcode-telematics-sim` deployed, Running, sending nothing (1 of 10 connector slots)
- `condense/gps-generator` written, `npm run dry` works
- No Condense app yet, no transform yet

## Next
1. Check #condense-help for an answer about the simulator. Log back in to console.condense.io.
2. Kafka check from my laptop:
   ```
   cp .env.example .env.local   # fill in from the Kafka portal
   npm i kafkajs dotenv
   node scripts/kafka-smoke.mjs
   ```
   Should print `CONNECTED` and the partition offsets.
3. Run the generator against Kafka for a minute:
   ```
   cd condense/gps-generator && npm i
   KAFKA_BROKERS=... KAFKA_USERNAME=... KAFKA_PASSWORD=... node index.js
   ```
   Then check the Kafka portal (Messaging > Batch fetch, group `glyphcode_inspect`) and save a few messages to `samples/telemetry_raw.jsonl`.
4. Create the Condense app `curbpulsegenerator` (JavaScript), connect GitHub, pick this repo and `main`. See how it wants the project laid out and how env vars work. Password goes in as a masked env var. Build, publish as custom input connector, deploy.
5. If the official simulator comes back, grab its real messages too.
6. Then the transform.

## Secrets
Only in `.env.local` (git-ignored) or Condense masked env vars. Never in code or commits.
