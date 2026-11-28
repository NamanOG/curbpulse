<img src="docs/brand/logo.svg" width="48" alt="" />

# CurbPulse

Air traffic control for the curb. CurbPulse watches delivery vans' live GPS and their next planned stop, sees when two vans are about to arrive at the same small loading zone, and warns the later one before it gets there. The dispatcher (or auto mode) can swap its stops around or send it to a nearby zone with room. No cameras or street sensors, just GPS streamed through Condense.

Built for Configure 2026 (Condense x Bosch MPS), team GlyphCode.

## What it does

- **Curb clash alerts.** Joins live GPS with dispatch plans, works out who gets to each zone first, and flags vans that will find it full. Suggests the cheapest fix: do the next stop first, park nearby and walk, or slow down.
- **Time lost at the curb.** Live count of minutes spent circling for space and double parking, next to the minutes saved by alerts.
- **Curbs nobody mapped.** Spots where several vans keep stopping for a while get picked up automatically. Useful in cities like Bengaluru where most loading spots aren't marked.

Parked counts are observed. Arrivals and waits are predictions and are labelled that way. It never says a bay is free.

## How it works

```
gps generator --gps--> glyphcode_telemetry_raw  --+
   (Condense)  --plan-> glyphcode_dispatch_plan  --+--> curbpulse transform --> glyphcode_curbpulse_events --> dashboard (Next.js, SSE)
       ^                                                 (Condense)                                              |
       +------------------ glyphcode_dispatch_commands <-------------------------------- "swap stops" ----------+
```

All GPS data is simulated. Nothing here tracks real vehicles.

## Repo

- `condense/gps-generator` - fake delivery vans in central Bengaluru, they circle when a stop is full and follow reroutes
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
