# Architecture

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="architecture-dark.png">
  <img alt="CurbPulse architecture: van GPS goes into Kafka in Condense, the transform predicts clashes, the dashboard shows them, and the dispatcher's fix goes back to the van" src="architecture-light.png">
</picture>

```
gps generator --gps--> glyphcode_telemetry_raw  --+
data simulator ------> glyphcode_telemetry_raw  --+
gps generator --plan-> glyphcode_dispatch_plan  --+--> curbpulse transform --> glyphcode_curbpulse_events
                                                        |   (condense app)
                                                        +-- http via condense ingress: /state, /events (SSE), POST /command
                                                                  |
                                                        dashboard on vercel (next.js) --> browser
dashboard "send" --> POST /command --> transform --> glyphcode_dispatch_commands --> gps generator (van follows it)
```

## Pieces

**1. GPS generator** (`condense/gps-generator`, custom input connector in Condense)
8 fake vans leave a depot in central Bengaluru and do drops at 5 busy stops plus 2 unmapped ones. Each van sends a GPS point every few seconds and its next stop to `glyphcode_dispatch_plan`. If a stop is full the van circles or double parks, like real life. It also listens on `glyphcode_dispatch_commands` and follows reroutes.

**2. Data Simulator** (Condense library connector)
The official telematics simulator also writes to the raw topic. Its points are random worldwide, so the transform keeps the format handling but drops anything outside our area.

**3. Transform** (`condense/transform`, custom transform in Condense, app `curbpulse` 0.3.0)
All the logic is in `engine.js`, plain JS with no Kafka in it, so it's tested on its own (`npm test`). `index.js` wraps it with kafkajs and `server.js` exposes it over HTTP.
- normalize both GPS formats into one
- per van: which zone it's in, did it stop, how long it's been there
- per zone: who's parked now (observed) and who's heading there with an ETA (predicted)
- clash: works out who gets the bay first and which van will find it full, a few minutes before it arrives
- suggests the cheapest fix: do the next stop first, or park at a zone nearby and walk
- discovered curbs: places outside any zone where 2+ different vans keep stopping
- running totals: time lost near stops (estimate) and time saved (only counted when a dashboard command was followed by the plan change)

Writes everything to `glyphcode_curbpulse_events` with a `type` field (`position`, `zone_state`, `clash_predicted`, `spot_discovered`, `fleet_stats` ...).

**4. Dashboard** (`web`, Next.js on Vercel)
Reads the transform through its Condense ingress URL (`CURBPULSE_HTTP_URL`) and streams to the browser with SSE. It can also read Kafka directly (`CURBPULSE_SOURCE=kafka`) when it runs on a normal Node host. Map, clash cards with a countdown, one tap (or auto) to send the fix.

## Restarts and redeploys
- Engine state is in memory. On start the transform replays the last 30 min of the topics (`FROM_BEGINNING=1` with a new consumer group) to rebuild it.
- When a new transform version starts next to an old one, it reads the events topic first and only starts writing once it has caught up (`handoff.js`), so there's one writer at a time.
