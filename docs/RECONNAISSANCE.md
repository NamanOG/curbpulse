# Notes on the Condense setup

Checked on 28 Nov. (C) = I saw it myself, (D) = from docs or rulebook, (V) = heard it, not checked, (?) = don't know yet.

## Workspace
- Condense Core v3.0.0, workspace GlyphCode, Sandbox env on the free plan (C)
- Started empty: no pipelines, no apps (C)
- Library only has 5 connectors (C):
  - Data Simulator (input): Industrial, Soil Sensor, Telematics, Wearable, Credit Card. Writes to Kafka, needs bootstrap URL, username, password, interval (min 1000 ms)
  - Scania (input): needs a Scania account, not useful for us
  - Kafka -> NATS, NATS -> Kafka, NATS -> MongoDB
- No HTTP/webhook output connector in our library (C). someone said there is one (V), but it's not there.
- Custom code goes in "Applications": Python, JS, C/C++, Java or Go. Code lives in a GitHub repo, gets built into a container, then published as a custom transform or connector (D). Can expose an HTTP server (D).
- Drafts with no activity for 3 hours get deleted, so commit often (D, rulebook)

## Kafka
- Portal: kafka-sandbox.condense.io, cluster "Hackathon", 2 brokers (C)
- SASL_PLAINTEXT + SCRAM-SHA-512, user `glyphcode`, password is in the portal (C)
- We can only create topics and consumer groups starting with `glyphcode_` (C)
- New topics are locked to 2 partitions and 30 min retention (C)
- Cluster is shared, no uptime promise, so clients need retries (D)

## Telemetry
- Docs example for the Telematics simulator (V): `deviceId, timestamp, latitude, longitude, speed, fuelLevel, engineTemperature, ignition`
- Deployed `glyphcode-telematics-sim` (Telematics, 2000 ms). Shows Running but sends nothing, 0 messages after 40+ min and no logs (C). Other teams on Discord have the same problem (C).
- Organisers said on Discord we can use our own data or simulator (C), so I wrote `condense/gps-generator`.
- No starter kit posted yet (C)

## Rules that matter
- Ingestion, processing and routing have to run on Condense, and it must be real time
- Max 10 deployed connectors
- Submit by Sun 29 Nov 11:59 PM IST: public GitHub repo + commit SHA, video (max 5 min), architecture diagram, README, write-up, declarations, MIT/Apache license
- Judging: Condense use 30, mobility impact 25, completeness 20, innovation 15, presentation 10

## Still open
- Why the official simulator is silent
- Can my laptop reach the Kafka cluster directly (the cloud sandbox can't)
- How a custom app gets its Kafka settings, whether it can keep state in memory, what happens on restart
