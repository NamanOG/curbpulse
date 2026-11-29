<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/brand/logo-dark.png">
  <img src="docs/brand/logo-light.png" width="300" alt="CurbPulse">
</picture>

**Air traffic control for the curb.**

A delivery van in central Bengaluru gets to its stop, finds the two loading spaces taken, and spends the next five minutes circling the block or double parked with its hazards on. Every dispatcher already knows where each van is going next. Nobody puts that together with where the other vans are going.

CurbPulse does. It joins live van GPS with each van's next planned stop, works out who reaches each small loading zone first, and warns the van that's going to find it full, a few minutes before it gets there. The dispatcher taps once (or turns on auto) and the van swaps its next two stops or parks at a zone nearby with room. No cameras, no street sensors, just GPS streamed through Condense.

Built for Configure 2026 (Condense x Bosch MPS), team GlyphCode.

**Live:** https://curbpulse.vercel.app (the dashboard, reading the transform running in Condense)

## For the jury

- Live dashboard: https://curbpulse.vercel.app (no login)
- See the Condense pipeline running without a Condense login: open **Live pipeline** in the dashboard sidebar (on a phone, under Activity). It shows each stage (vans connector, Kafka topics, transform, dashboard, reroutes back) with live counts and rates read from the transform, plus a dated screenshot of the Condense canvas.
- Condense workspace **GlyphCode** on app.condense.io, Pipelines page: 3 connectors running, `curbpulse-vans-v2` (our input connector, app `curbpulsegenerator` 0.3.0), `glyphcode-telematics-sim` (Condense Data Simulator) and `curbpulse-transform-v3` (our transform, app `curbpulse` 0.3.0). Happy to add a jury email to the workspace if you want to look inside.
- The transform's live health, straight from Condense, no login: https://app.condense.io/da0b87bb-225a-4a72-8dc6-c61f8a8c57f8/health (and `/state` for the full picture)
- Architecture: [docs/architecture.md](docs/architecture.md)

## What it does

- **Conflict alerts.** Joins live GPS with dispatch plans, works out who gets to each loading zone first, and flags vans predicted to find every bay taken. Suggests the cheapest fix: do the next stop first, or park at a zone nearby and walk.
- **Discovered curbs.** Places outside any mapped zone where 2 or more vans keep stopping get picked up automatically. Useful in cities like Bengaluru where most loading spots aren't marked.
- **Running totals.** Time lost near stops (an estimate from GPS speed and position) and time saved (the predicted saving, counted only when a dashboard command was followed by that plan change). Both are labelled for what they are.

Parked counts are observed. Arrivals and waits are predictions and are labelled that way. It never says a bay is free.

## Does it help?

`node scripts/impact.mjs 3 <seed>` plays the same 3 hour shift for 8 vans twice, once ignoring the alerts and once following them.

| seed | time lost at the curb, alerts ignored | alerts followed | less |
|---|---|---|---|
| 7 | 149 min | 96 min | 35% |
| 11 | 142 min | 80 min | 44% |
| 23 | 142 min | 108 min | 24% |

Same number of drops either way. It's a simulation, so read it as "this is the size of the problem", not a promise.

## How it works

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/architecture-dark.png">
  <img alt="CurbPulse architecture: van GPS goes into Kafka in Condense, the transform predicts clashes, the dashboard shows them, and the dispatcher's fix goes back to the van" src="docs/architecture-light.png">
</picture>

```
gps generator --gps--> glyphcode_telemetry_raw  --+
   (Condense)  --plan-> glyphcode_dispatch_plan  --+--> curbpulse transform --> glyphcode_curbpulse_events --> dashboard (Next.js, SSE)
       ^                                                 (Condense)                                              |
       +------------------ glyphcode_dispatch_commands <-------------------------------- "swap stops" ----------+
```

All GPS data is simulated. Nothing here tracks real vehicles.

## Repo

- `condense/gps-generator` - fake delivery vans in central Bengaluru. They drive real streets (OpenStreetMap road data, one-way streets respected), circle the block when a stop is full and follow reroutes
- `condense/transform` - all the logic (`engine.js`, with tests) plus the Kafka wrapper that runs in Condense
- `web` - the dispatcher dashboard
- `scripts/local-demo.mjs` - runs vans + engine on one machine without Kafka
- `docs/` - architecture, data format, decisions, why this is different

## Run it

Dashboard against the local simulation (no Kafka needed):

```
node scripts/local-demo.mjs
cd web && npm i && npm run dev     # http://localhost:3000
```

Against Condense: set `CURBPULSE_SOURCE=kafka` and the Kafka details in `web/.env.local` (see `web/.env.example`), or point `CURBPULSE_HTTP_URL` at the transform's exposed URL.

Tests: `cd condense/transform && npm test`

## Setup

Copy `.env.example` to `.env.local` and fill in the Kafka details from the Condense Kafka portal. Never commit `.env.local`.

## Credits

Street data for the simulated vans and the map: © OpenStreetMap contributors, ODbL 1.0 (https://www.openstreetmap.org/copyright). `scripts/build-roads.mjs` rebuilds the street graph from an OpenStreetMap export.
