# CurbPulse

Live curbside view for last-mile delivery fleets. Shows where vans are stopping, how long they sit at loading spots, and which spots are getting crowded, so a dispatcher can send the next van somewhere less busy.

Built for Configure 2026 (Condense x Bosch MPS), team GlyphCode.

## How it works (current plan)

```
van GPS generator -> Kafka (glyphcode_telemetry_raw) -> CurbPulse transform -> glyphcode_curbpulse_events -> Next.js dashboard
       (Condense)                                          (Condense)
```

- All GPS data is simulated. Nothing here tracks real vehicles.
- The app only knows about vans in our own fleet. It can't tell if a loading bay is actually free, only how busy it looks from our vans.

## Status

Day 1: Kafka topic and Condense workspace set up, generator written. Transform and dashboard next.

## Repo

- `condense/gps-generator` - fake delivery vans driving between stops in central Bengaluru
- `scripts/kafka-smoke.mjs` - quick check that we can read from the Kafka cluster
- `docs/` - notes, architecture, data format, decisions, how to run

## Setup

Copy `.env.example` to `.env.local` and fill in the Kafka details from the Condense Kafka portal. Never commit `.env.local`.
