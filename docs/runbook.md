# Runbook

## Running now (28 Nov, 4 PM)
All in the GlyphCode Condense workspace, all writing to the shared Kafka:

| what | type | reads | writes |
|---|---|---|---|
| glyphcode-telematics-sim | Data Simulator (Telematics) | | glyphcode_telemetry_raw |
| curbpulse-vans (app `curbpulsegenerator`) | custom Input Connector | | glyphcode_telemetry_raw |
| curbpulse-transform (app `curbpulse`) | custom Transform | glyphcode_telemetry_raw | glyphcode_curbpulse_events |

Checked: positions and zone_state show up in glyphcode_curbpulse_events within a minute of deploy (Kafka portal > Messaging > Batch fetch, group glyphcode_inspect).

## How to ship a new version of an app
1. Code lives in this repo. The Condense apps aren't linked to git, so copy the folder into the app's IDE workspace (`/home/condense/workspace`).
2. Publish Application > Update Existing, bump the version.
3. Deploy, put the SASL password in KAFKA_PASSWORD (it's not the portal login).

## Notes
- Condense log viewer shows nothing for our apps, so check the topics instead.
- Topics are 2 partitions, 30 min retention. Organisers ask max 10 topics per team.
- Replicas are locked to 1, so the transform's in-memory state is fine.

## Secrets
Only in `.env.local` (git-ignored) or Condense Password-type ENVs. Never in code or commits.
