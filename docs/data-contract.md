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

## Events (`glyphcode_curbpulse_events`), draft

One topic, `type` tells you what it is.

- `position`: `vehicleId, ts, lat, lon, speed`
- `zone_entered` / `zone_stopped` / `zone_left`: `vehicleId, zoneId, ts, dwellSec`
- `zone_state`: `zoneId, ts, vansNow, arrivals15m, avgDwellSec, expectedNext15m, confidence, pressure (low|medium|high), suggestion`

`vansNow` is what we actually see. `expectedNext15m` is a guess and is shown as one. We never say a bay is free.
