// each van: drive to next stop, wait there a few min, repeat
import { DEPOT, STOPS } from './scenario.js';

const R = 6371000;
const rad = (d) => (d * Math.PI) / 180;
export function distM(a, b) {
  const dLat = rad(b.lat - a.lat), dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
const stopById = Object.fromEntries([DEPOT, ...STOPS].map((s) => [s.id, s]));

export function createVan(def, rng = Math.random) {
  return {
    id: def.id,
    targets: [...def.route, 'depot'],
    idx: 0,
    pos: { lat: DEPOT.lat + (rng() - 0.5) * 0.0004, lon: DEPOT.lon + (rng() - 0.5) * 0.0004 },
    mode: 'dwell',
    dwellLeftS: 10 + rng() * 60, // stagger departures
    speedKmh: 0,
    fuel: 60 + rng() * 35,
    engineC: 70,
  };
}

// Advance one van by dtS simulated seconds. Returns the van (mutated).
export function step(v, dtS, rng = Math.random, cfg = { dwellMinS: 120, dwellMaxS: 540 }) {
  if (v.mode === 'dwell') {
    v.speedKmh = 0;
    v.dwellLeftS -= dtS;
    v.engineC = Math.max(60, v.engineC - 0.05 * dtS);
    if (v.dwellLeftS <= 0) v.mode = 'drive';
    return v;
  }
  const target = stopById[v.targets[v.idx]];
  v.speedKmh = Math.max(5, Math.min(40, (v.speedKmh || 18) + (rng() - 0.5) * 6));
  const moveM = (v.speedKmh / 3.6) * dtS;
  const d = distM(v.pos, target);
  if (moveM >= d) {
    v.pos = { lat: target.lat + (rng() - 0.5) * 0.00008, lon: target.lon + (rng() - 0.5) * 0.00008 }; // park within ~5m of the stop
    v.speedKmh = 0;
    v.mode = 'dwell';
    v.dwellLeftS = target.id === 'depot' ? 60 : cfg.dwellMinS + rng() * (cfg.dwellMaxS - cfg.dwellMinS);
    v.idx = (v.idx + 1) % v.targets.length;
  } else {
    const f = moveM / d;
    v.pos = { lat: v.pos.lat + (target.lat - v.pos.lat) * f, lon: v.pos.lon + (target.lon - v.pos.lon) * f };
    v.fuel = Math.max(5, v.fuel - 0.0004 * moveM);
    v.engineC = Math.min(95, v.engineC + 0.02 * dtS);
  }
  return v;
}

// same fields as the condense telematics simulator, plus source
export function toEvent(v, now = new Date()) {
  return {
    deviceId: v.id,
    timestamp: now.toISOString(),
    latitude: +v.pos.lat.toFixed(6),
    longitude: +v.pos.lon.toFixed(6),
    speed: +v.speedKmh.toFixed(1), // km/h
    fuelLevel: +v.fuel.toFixed(1), // %
    engineTemperature: Math.round(v.engineC), // °C
    ignition: true,
    source: 'curbpulse-sim',
  };
}
