// all the curbpulse logic. no kafka in here, just events in -> events out,
// so it can be tested locally and wrapped by whatever runs it in condense.

const R = 6371000;
const rad = (d) => (d * Math.PI) / 180;
export function distM(aLat, aLon, bLat, bLon) {
  const dLat = rad(bLat - aLat), dLon = rad(bLon - aLon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(aLat)) * Math.cos(rad(bLat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

const DEFAULTS = {
  stopSpeedKmh: 3,   // slower than this = standing still
  stopAfterS: 30,    // must stand still this long inside a zone to count as a stop
  windowS: 15 * 60,  // look-back / look-ahead window
  headingMaxM: 2000, // only count vans this close as "heading to" a zone
};

export function createEngine(zones, opts = {}) {
  const cfg = { ...DEFAULTS, ...opts };
  const vans = new Map(); // deviceId -> state
  const zs = new Map(zones.map((z) => [z.id, { zone: z, stopped: new Map(), arrivals: [], dwells: [] }]));

  function zoneAt(lat, lon) {
    for (const z of zones) if (distM(lat, lon, z.lat, z.lon) <= z.radiusM) return z;
    return null;
  }

  // nearest zone this van is getting closer to (and isn't inside)
  function headingTo(v, lat, lon) {
    if (!v.last) return null;
    let best = null;
    for (const z of zones) {
      const before = distM(v.last.lat, v.last.lon, z.lat, z.lon);
      const now = distM(lat, lon, z.lat, z.lon);
      if (now < before - 1 && now <= cfg.headingMaxM && now > z.radiusM && (!best || now < best.distM)) best = { zoneId: z.id, distM: now };
    }
    return best;
  }

  // takes one raw gps message, returns curbpulse events
  function process(raw) {
    const out = [];
    const ts = Date.parse(raw.timestamp);
    const lat = raw.latitude, lon = raw.longitude, speed = raw.speed ?? 0;
    if (!raw.deviceId || Number.isNaN(ts) || typeof lat !== 'number' || typeof lon !== 'number') return out;

    let v = vans.get(raw.deviceId);
    if (!v) { v = { id: raw.deviceId, zoneId: null, enteredAt: 0, stillSince: null, stoppedAt: null }; vans.set(v.id, v); }

    const heading = speed > cfg.stopSpeedKmh ? headingTo(v, lat, lon) : null;
    v.heading = heading ? { ...heading, etaS: heading.distM / Math.max(speed / 3.6, 1) } : null;
    out.push({ type: 'position', vehicleId: v.id, ts: raw.timestamp, lat, lon, speed, heading: v.heading?.zoneId ?? null });

    const z = zoneAt(lat, lon);
    const zid = z?.id ?? null;

    // left the zone it was in
    if (v.zoneId && v.zoneId !== zid) {
      const zstate = zs.get(v.zoneId);
      if (v.stoppedAt) {
        const dwellSec = Math.round((ts - v.stoppedAt) / 1000);
        zstate.dwells.push({ ts, dwellSec });
        zstate.stopped.delete(v.id);
        out.push({ type: 'zone_left', vehicleId: v.id, zoneId: v.zoneId, ts: raw.timestamp, dwellSec });
      }
      v.zoneId = null; v.stoppedAt = null; v.stillSince = null;
    }

    // entered a zone
    if (zid && v.zoneId !== zid) {
      v.zoneId = zid; v.enteredAt = ts; v.stoppedAt = null; v.stillSince = null;
      out.push({ type: 'zone_entered', vehicleId: v.id, zoneId: zid, ts: raw.timestamp });
    }

    // standing still inside a zone long enough = a stop
    if (v.zoneId && !v.stoppedAt) {
      if (speed < cfg.stopSpeedKmh) {
        v.stillSince ??= ts;
        if (ts - v.stillSince >= cfg.stopAfterS * 1000) {
          v.stoppedAt = v.stillSince;
          const zstate = zs.get(v.zoneId);
          zstate.stopped.set(v.id, v.stoppedAt);
          zstate.arrivals.push(v.stoppedAt);
          out.push({ type: 'zone_stopped', vehicleId: v.id, zoneId: v.zoneId, ts: raw.timestamp });
        }
      } else v.stillSince = null;
    }

    v.last = { lat, lon, ts };
    return out;
  }

  // one zone_state per zone. observed numbers are what we saw, expected is a guess.
  function snapshot(nowMs) {
    const from = nowMs - cfg.windowS * 1000;
    const res = [];
    for (const { zone, stopped, arrivals, dwells } of zs.values()) {
      while (arrivals.length && arrivals[0] < from) arrivals.shift();
      while (dwells.length && dwells[0].ts < from) dwells.shift();

      const vansNow = stopped.size;
      const avgDwellSec = dwells.length ? Math.round(dwells.reduce((s, d) => s + d.dwellSec, 0) / dwells.length) : null;

      // vans heading here that should arrive inside the window
      let incoming = 0;
      for (const v of vans.values()) if (v.heading?.zoneId === zone.id && v.heading.etaS <= cfg.windowS) incoming++;

      // vans already here that probably won't have left by the end of the window
      const dwellGuess = avgDwellSec ?? 300;
      let staying = 0;
      for (const since of stopped.values()) if ((nowMs - since) / 1000 + cfg.windowS / 2 < dwellGuess) staying++;
      const expectedNext15m = staying + incoming;

      // confidence goes up as we've seen more completed stops here
      const confidence = Math.min(1, 0.3 + 0.1 * dwells.length);
      const load = Math.max(vansNow, expectedNext15m) / zone.capacity;
      const pressure = load >= 1 ? 'high' : load >= 0.5 ? 'medium' : 'low';

      res.push({
        type: 'zone_state', zoneId: zone.id, name: zone.name, ts: new Date(nowMs).toISOString(),
        capacity: zone.capacity, vansNow, arrivals15m: arrivals.length, avgDwellSec, incoming, expectedNext15m,
        confidence: +confidence.toFixed(2), coverage: dwells.length >= 3 ? 'ok' : 'low', pressure,
      });
    }

    // suggestion: if a zone is busy, point to the least busy one
    const order = { low: 0, medium: 1, high: 2 };
    const calmest = [...res].sort((a, b) => order[a.pressure] - order[b.pressure] || a.expectedNext15m - b.expectedNext15m)[0];
    for (const s of res) {
      s.suggestion = s.pressure === 'high' && calmest && calmest.zoneId !== s.zoneId && calmest.pressure !== 'high'
        ? `busy, try ${calmest.name}`
        : s.pressure === 'high' ? 'busy, hold the next van' : 'ok to send';
    }
    return res;
  }

  return { process, snapshot, vans, zones: zs };
}
