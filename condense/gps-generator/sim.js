// each van: drive to next stop, wait there a few min, repeat.
// if the stop is full when it gets there, it drives around the block and tries again,
// and after two tries it double parks. that's the problem curbpulse is trying to stop.
import { DEPOT, STOPS } from './scenario.js';

const R = 6371000;
const rad = (d) => (d * Math.PI) / 180;
export function distM(a, b) {
  const dLat = rad(b.lat - a.lat), dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
export const stopById = Object.fromEntries([DEPOT, ...STOPS].map((s) => [s.id, s]));

export function createVan(def, rng = Math.random) {
  return {
    id: def.id,
    targets: [...def.route, 'depot'],
    idx: 0,
    pos: { lat: DEPOT.lat + (rng() - 0.5) * 0.0004, lon: DEPOT.lon + (rng() - 0.5) * 0.0004 },
    mode: 'dwell',
    at: 'depot',
    dwellLeftS: 10 + rng() * 90, // stagger departures
    speedKmh: 0,
    fuel: 60 + rng() * 35,
    engineC: 70,
    tries: 0,
    outbox: [], // plan messages waiting to be sent
  };
}

export const target = (v) => v.targets[v.idx];

// what dispatch knows: next stop and the one after it, with coordinates
export function planOf(v) {
  const next = stopById[target(v)], after = stopById[v.targets[(v.idx + 1) % v.targets.length]];
  return { deviceId: v.id, nextStopId: next.id, nextLat: next.lat, nextLon: next.lon, afterStopId: after.id, afterName: after.name, afterLat: after.lat, afterLon: after.lon };
}
function announce(v) { v.outbox.push(planOf(v)); }

// dispatch changed this van's plan. if the new stop is the one after, swap the two,
// otherwise replace the next stop (park somewhere else and walk)
export function reroute(v, stopId) {
  if (!stopById[stopId] || target(v) === stopId) return false;
  const nextIdx = (v.idx + 1) % v.targets.length;
  if (v.targets[nextIdx] === stopId) v.targets[nextIdx] = target(v);
  v.targets[v.idx] = stopId;
  if (v.mode === 'circle') v.mode = 'drive';
  v.tries = 0;
  announce(v);
  return true;
}

// vans parked at a stop right now
export const parkedAt = (vans, stopId) => vans.filter((o) => o.mode === 'dwell' && o.at === stopId).length;

// Advance one van by dtS simulated seconds. vans = the whole fleet, so it can see full stops.
export function step(v, dtS, vans = [], rng = Math.random, cfg = { dwellMinS: 150, dwellMaxS: 480 }) {
  if (v.mode === 'dwell') {
    v.speedKmh = 0;
    v.dwellLeftS -= dtS;
    v.engineC = Math.max(60, v.engineC - 0.05 * dtS);
    if (v.dwellLeftS <= 0) { v.mode = 'drive'; v.at = null; announce(v); }
    return v;
  }

  if (v.mode === 'circle') {
    // slow loop around the stop
    v.circleLeftS -= dtS;
    v.speedKmh = 6 + rng() * 5;
    v.angle += ((v.speedKmh / 3.6) * dtS) / 110;
    const c = stopById[target(v)];
    v.pos = { lat: c.lat + Math.sin(v.angle) * 0.0011, lon: c.lon + Math.cos(v.angle) * 0.0011 };
    if (v.circleLeftS <= 0) v.mode = 'drive';
    return v;
  }

  const t = stopById[target(v)];
  v.speedKmh = Math.max(8, Math.min(35, (v.speedKmh || 18) + (rng() - 0.5) * 6));
  const moveM = (v.speedKmh / 3.6) * dtS;
  const d = distM(v.pos, t);
  if (moveM >= d) {
    const full = t.capacity && parkedAt(vans, t.id) >= t.capacity;
    if (full && v.tries < 2) {
      v.tries++;
      v.mode = 'circle';
      v.circleLeftS = 60 + rng() * 90;
      v.angle = rng() * Math.PI * 2;
      return v;
    }
    v.pos = { lat: t.lat + (rng() - 0.5) * 0.00008, lon: t.lon + (rng() - 0.5) * 0.00008 }; // park within ~5m of the stop
    v.speedKmh = 0;
    v.mode = 'dwell';
    v.at = t.id;
    v.tries = 0;
    v.dwellLeftS = t.id === 'depot' ? 60 : cfg.dwellMinS + rng() * (cfg.dwellMaxS - cfg.dwellMinS);
    v.idx = (v.idx + 1) % v.targets.length;
  } else {
    const f = moveM / d;
    v.pos = { lat: v.pos.lat + (t.lat - v.pos.lat) * f, lon: v.pos.lon + (t.lon - v.pos.lon) * f };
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

// plan message for the dispatch topic
export const toPlan = (p, now = new Date()) => ({ ...p, timestamp: now.toISOString(), source: 'curbpulse-dispatch' });
