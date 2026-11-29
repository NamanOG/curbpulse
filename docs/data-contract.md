# Data format

## Raw GPS (`glyphcode_telemetry_raw`)

Two things write here, with different shapes. `condense/transform/normalize.js` turns both into one.

### Condense Data Simulator (Telematics), seen live 28 Nov

Started sending once the connector had the SASL password (not the portal login). Samples in `samples/telemetry_raw.jsonl`.

```json
{"vehicleId":"20101091","timestamp":1795860101,"location":{"lat":-35.97,"lon":144.9763},"speed":29.38,"rpm":1211,"fuelLevel":87.88,"engineTemp":94,"tirePressure":{"frontLeft":33.6,"frontRight":31.47,"rearLeft":33.01,"rearRight":34.44},"ignition":"on"}
```

- Key = vehicleId. Seen 3 vehicles (20101091, 20101093, 20101094) in 20 messages
- `timestamp` is epoch **seconds**
- `ignition` is a string, `"on"` / `"off"`
- Lat/lon are random points all over the world, a new one every message. Speed 3 to 120, no unit given (assuming km/h)
- So it proves the pipeline works, but it can't drive geofencing. The transform drops points that aren't near our zones.
- Not the same fields as the docs example (docs said deviceId/latitude/longitude/engineTemperature)

### Our generator (`source: curbpulse-sim`)

```json
{"deviceId":"VAN-01","timestamp":"2026-11-28T10:30:00.000Z","latitude":12.98215,"longitude":77.6083,"speed":0,"fuelLevel":74.5,"engineTemperature":60,"ignition":true,"source":"curbpulse-sim"}
```

| field | type | unit |
|---|---|---|
| deviceId | string | |
| timestamp | ISO string | UTC |
| latitude, longitude | number | degrees |
| speed | number | km/h |
| fuelLevel | number | % |
| engineTemperature | number | °C |
| ignition | boolean | |
| source | string | `curbpulse-sim` for our generator |

Message key = deviceId.

## Dispatch plan (`glyphcode_dispatch_plan`)

Written by the generator when a van leaves a stop, and for every van once a minute. Key = deviceId.

```json
{"deviceId":"VAN-03","nextStopId":"church-st","nextLat":12.9752,"nextLon":77.6031,"afterStopId":"st-marks-rd","afterName":"St Mark's Road","afterLat":12.9735,"afterLon":77.6005,"timestamp":"...","source":"curbpulse-dispatch"}
```

A real fleet's dispatch system knows this already, so it's fair game.

## Commands (`glyphcode_dispatch_commands`)

Written by the dashboard, read by the generator. `{"type":"reroute","vehicleId":"VAN-03","toStopId":"st-marks-rd","ts":"...","by":"dashboard"}`. If `toStopId` is the van's stop after next, the two get swapped. Otherwise it replaces the next stop. The transform reads this topic too, so a command published straight to Kafka (the dashboard's kafka mode) is treated as confirmed, same as one sent through the transform's POST /command. Credit needs proof the command came first: the transform must have read it before the plan change, and its `ts` must be at or before the plan change's `timestamp`. If either timestamp is missing, or the command turns up late, there's no credit. Commands older than 5 minutes are ignored.

## Events (`glyphcode_curbpulse_events`)

One topic, `type` tells you what it is. Every event the transform writes carries `src` (which transform wrote it, e.g. `curbpulse-transform-v3`). A new transform stays quiet on this topic while an older one is still writing to it, and takes over 30 s after the old one stops. It also doesn't write until it has read this topic up to where it ended at startup, so a replay can't hide the older writer from it.

- `position`: `vehicleId, ts, lat, lon, speed, heading`
- `zone_entered` / `zone_stopped` / `zone_left`: `vehicleId, zoneId, ts, dwellSec`
- `zone_state` (every 5 s per zone): `zoneId, name, lat, lon, radiusM, capacity, vansNow, arrivals15m, avgDwellSec, incoming, expectedNext15m, peak10m, confidence, coverage, pressure (low|medium|full|high), suggestion, stayS, parkedVans [{vehicleId, forS, leavesInS}], arriving [{vehicleId, etaS}]`. `parkedVans` is what the GPS shows; `leavesInS`, `arriving` and `stayS` (the dwell used for guesses) are predictions. Older transforms don't send the last three, the dashboard copes.
- `clash_predicted`: `vehicleId, zoneId, zoneName, etaS, busyAtEta, capacity, waitS, action (swap|reroute|hold), to {stopId, name}, costS, extraDriveS, walkS, savedS, confidence`. Sent when it's new or the advice changes.
- `clash_cleared`: `vehicleId, zoneId, why`
- `clash_averted`: `vehicleId, zoneId, toStopId, savedS` when the van's plan moves off the zone we warned about to the stop a dashboard command asked for, and only once that command was confirmed published. If the publish fails the command is dropped and no credit is given, even if the plan changes anyway. A plan change with no matching command sends `clash_cleared` with `why: 'plan changed'` instead and takes no credit
- `spot_discovered`: `spotId, lat, lon, stops, vans, avgDwellSec, first`
- `fleet_stats` (every 5 s): `vans, moving, parked, wastedS, circlingS, doubleParkedS, savedS, clashesPredicted, clashesAverted, clashesActive, spotsFound`

`vansNow` is what we actually see. Everything about the future is a guess and is shown as one. We never say a bay is free.

## How a clash is worked out

1. Each van's ETA to its next stop = distance / max(speed, 15 km/h).
2. For each zone, vans parked now stay for the average dwell seen there (5 min until we've seen some), and planned arrivals take a space from their ETA.
3. Walk vans in ETA order. If a zone's spaces are all taken at a van's ETA, and the first one frees up more than a minute later, that's a clash.
4. Options, cheapest wins: wait (cost = wait), swap with the stop after (cost = extra driving), park at a zone under 900 m away with room (extra driving + walking there and back).
5. An alert only clears after 30 s of looking fine, so it doesn't flicker.
