# Architecture

```
gps-generator ---> glyphcode_telemetry_raw ---> curbpulse transform ---> glyphcode_curbpulse_events ---> Next.js server ---SSE---> browser map
(Condense app,       (Kafka)                    (Condense app)              (Kafka)                      (kafkajs)
 input connector)
```

## Pieces

**1. Generator** (`condense/gps-generator`)
Six fake vans leave a depot, drive to shared stops, wait a few minutes, move on. Published as a custom input connector in Condense. The official Data Simulator is also deployed and will be used if it starts working.

**2. Transform** (one Condense app, JS)
Reads raw GPS and keeps a bit of state per van in memory:
- is the van inside a loading zone? (simple distance/polygon check)
- did it stop there? (speed under ~3 km/h for a while)
- how long has it been there (dwell)
- how busy is each zone right now, and how busy it'll probably be in the next 15 min based on vans heading there

Writes everything to one topic, `glyphcode_curbpulse_events`, with a `type` field (`position`, `zone_entered`, `zone_stopped`, `zone_left`, `zone_state`).

**3. Dashboard** (Next.js)
A small Node consumer reads the events topic and pushes them to the browser with Server-Sent Events. Map + zone list + dispatch suggestions. Runs on a normal Node host, not Vercel serverless, since the Kafka consumer has to stay connected.

## If something doesn't work
- Can't reach Kafka from outside Condense: let the transform expose an HTTP endpoint and stream from there
- Can't build apps in Condense: keep the transform logic as plain JS with tests so it can move easily

## Still to check
- How custom apps get their Kafka settings, whether running more than one copy would split the in-memory state, what happens on restart
