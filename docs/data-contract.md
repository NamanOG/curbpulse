# Data format

## Raw GPS (`glyphcode_telemetry_raw`)

Same fields as the Condense Telematics simulator example (from docs, not seen live yet), plus `source`.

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

## Events (`glyphcode_curbpulse_events`), draft

One topic, `type` tells you what it is.

- `position`: `vehicleId, ts, lat, lon, speed`
- `zone_entered` / `zone_stopped` / `zone_left`: `vehicleId, zoneId, ts, dwellSec`
- `zone_state`: `zoneId, ts, vansNow, arrivals15m, avgDwellSec, expectedNext15m, confidence, pressure (low|medium|high), suggestion`

`vansNow` is what we actually see. `expectedNext15m` is a guess and is shown as one. We never say a bay is free.
