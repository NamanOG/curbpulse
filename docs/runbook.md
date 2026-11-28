# Runbook

## Running now (28 Nov, 4 PM)
All in the GlyphCode Condense workspace, all writing to the shared Kafka:

| what | type | reads | writes |
|---|---|---|---|
| glyphcode-telematics-sim | Data Simulator (Telematics) | | glyphcode_telemetry_raw |
| curbpulse-vans (app `curbpulsegenerator`) | custom Input Connector | | glyphcode_telemetry_raw |
| curbpulse-transform (app `curbpulse`) | custom Transform | glyphcode_telemetry_raw | glyphcode_curbpulse_events |

v0.2.0 of both apps (clash alerts, dispatch plan/commands) is published, waiting on deploy. New topics: glyphcode_dispatch_plan, glyphcode_dispatch_commands.

Checked: positions and zone_state show up in glyphcode_curbpulse_events within a minute of deploy (Kafka portal > Messaging > Batch fetch, group glyphcode_inspect).

## How to ship a new version of an app
1. Code lives in this repo. The Condense apps aren't linked to git, so copy the folder into the app's IDE workspace (`/home/condense/workspace`).
2. Publish Application > Update Existing, bump the version.
3. Deploy, put the SASL password in KAFKA_PASSWORD (it's not the portal login).
4. Condense can't bump a running connector's version, so deploy the new one, then delete the old one. Two transforms on the same group would split the data.

Copying files in: the IDE terminal chokes on lines over ~4KB, so tar+base64 the files, paste in ~3KB chunks with `printf %s '...' >> /tmp/x`, then `base64 -d /tmp/x | tar xzf -` and compare md5sum.

## Notes
- Logs tab on the deployed connector does show stdout (the transform prints its counters every few secs).
- Expose HTTPs Server toggle (bottom left of the app IDE) adds a `portNumber` ENV. Transform listens on PORT (default 8080), so put 8080 there.
- Topics are 2 partitions, 30 min retention. Organisers ask max 10 topics per team.
- Replicas are locked to 1, so the transform's in-memory state is fine.

## Secrets
Only in `.env.local` (git-ignored) or Condense Password-type ENVs. Never in code or commits.
