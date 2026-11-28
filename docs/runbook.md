# Runbook

## Running now (28 Nov, 4:30 PM)
All in the GlyphCode Condense workspace, all on the shared Kafka:

| what | type | reads | writes |
|---|---|---|---|
| glyphcode-telematics-sim | Data Simulator (Telematics) | | glyphcode_telemetry_raw |
| curbpulse-vans-v2 (app `curbpulsegenerator` 0.2.0) | custom Input Connector | glyphcode_dispatch_commands | glyphcode_telemetry_raw, glyphcode_dispatch_plan |
| curbpulse-transform-v2 (app `curbpulse` 0.2.0) | custom Transform | glyphcode_telemetry_raw, glyphcode_dispatch_plan | glyphcode_curbpulse_events, glyphcode_dispatch_commands |

Transform HTTP is public at `https://app.condense.io/d9274d42-c231-40bb-9b00-2569e189a24a` (Condense calls it "Ingress Path", it's under Environment Variables on the deployed connector). Add `/health`, `/state` or `/events` (SSE).

Checked 5 min after deploy: /state had 5 zone_state, fleet_stats with 8 vans, and a clash_predicted for VAN-07 at Church Street.

## Dashboard
Hosted on Vercel at https://curbpulse.vercel.app, project `curbpulse` in Naman's account, root `web/`, redeploys on every push to main. ENVs there: CURBPULSE_SOURCE=http, CURBPULSE_HTTP_URL=<transform url>.

## Next steps
1. Point the dashboard at Condense: in `web/.env.local` set `CURBPULSE_SOURCE=http` and `CURBPULSE_HTTP_URL=<transform url above>`, then `npm run dev` in `web/`. The browser only talks to the Next server, so CORS on the transform doesn't matter.
2. Check the header pill says "Condense transform", vans move on the map, and a "Swap stops" click shows up as a command in /health.
3. If /events doesn't stream through Condense's ingress, switch to `CURBPULSE_SOURCE=kafka` with the SASL creds in `.env.local`.
4. Pick the final logo (A is in the repo now).
5. Delete any leftover branches on GitHub (Branches page), main has everything.
6. Record the demo video, fill the submission form (due 29 Nov 23:59 IST), declare tools used.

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
