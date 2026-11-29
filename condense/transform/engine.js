// all the curbpulse logic. no kafka in here, just events in -> events out,
// so it can be tested locally and wrapped by whatever runs it in condense.
//
// three inputs:
//   process(gps)  one gps point from a van
//   plan(msg)     dispatch saying where a van is going next {deviceId, nextStopId}
//   snapshot(now) called every few seconds, returns zone states, clash alerts and fleet stats

const R = 6371000;
const rad = (d) => (d * Math.PI) / 180;
export function distM(aLat, aLon, bLat, bLon) {
  const dLat = rad(bLat - aLat), dLon = rad(bLon - aLon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(aLat)) * Math.cos(rad(bLat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

const DEFAULTS = {
  stopSpeedKmh: 3,     // slower than this = standing still
  stopAfterS: 30,      // must stand still this long inside a zone to count as a stop
  windowS: 15 * 60,    // look-back / look-ahead window for zone numbers
  headingMaxM: 2000,   // only count vans this close as "heading to" a zone
  clashLookS: 10 * 60, // warn about clashes this far ahead
  cityKmh: 15,         // assumed speed for etas when a van is crawling
  dwellGuessS: 300,    // until we've seen real stops at a zone
  altMaxM: 900,        // other zone must be this close to the original to be useful
  walkMps: 1.2,        // driver walking speed with a parcel
  circleNearM: 250,    // crawling this close to its stop without stopping = looking for space
  circleKmh: 12,
  spotMinStopS: 90,    // stop outside any zone this long = a curb someone used
  minWaitS: 60,        // a space freeing up within a minute isn't worth an alert
  spotCell: 0.0005,    // ~55 m grid for finding spots
  spotMinVans: 2,      // a spot needs stops from this many different vans
};

export function createEngine(zones, opts = {}) {
  const cfg = { ...DEFAULTS, ...opts };
  const ignore = opts.ignore ?? []; // places like the depot we don't want as discovered spots
  const zoneById = new Map(zones.map((z) => [z.id, z]));
  const vans = new Map(); // deviceId -> state
  const zs = new Map(zones.map((z) => [z.id, { zone: z, stopped: new Map(), arrivals: [], dwells: [] }]));
  const clashes = new Map(); // vehicleId -> active clash
  const spots = new Map();   // grid cell -> { lat, lon, stops, vans, dwellS, found }
  const stats = { circlingS: 0, doubleParkedS: 0, savedS: 0, predicted: 0, averted: 0 };

  function zoneAt(lat, lon) {
    for (const z of zones) if (distM(lat, lon, z.lat, z.lon) <= z.radiusM) return z;
    return null;
  }

  // nearest zone this van is getting closer to (and isn't inside). used when there's no plan.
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

  const etaS = (m, speedKmh) => m / (Math.max(speedKmh, cfg.cityKmh) / 3.6);

  function vanOf(id) {
    let v = vans.get(id);
    if (!v) { v = { id, zoneId: null, enteredAt: 0, stillSince: null, stoppedAt: null, plan: null, freeStillSince: null }; vans.set(id, v); }
    return v;
  }

  // where is it going and when does it get there. plan first, guess from direction if no plan.
  function updateHeading(v, lat, lon, speed) {
    const target = v.plan && zoneById.get(v.plan.stopId);
    if (target) {
      const d = distM(lat, lon, target.lat, target.lon);
      // inside the zone but not parked yet still counts as arriving (eta 0)
      v.heading = d > target.radiusM ? { zoneId: target.id, distM: d, etaS: etaS(d, speed), planned: true }
        : v.stoppedAt ? null : { zoneId: target.id, distM: 0, etaS: 0, planned: true };
    } else if (v.plan) {
      v.heading = null; // going somewhere that isn't one of our zones
    } else {
      const h = speed > cfg.stopSpeedKmh ? headingTo(v, lat, lon) : null;
      v.heading = h ? { ...h, etaS: h.distM / Math.max(speed / 3.6, 1), planned: false } : null;
    }
  }

  // dispatch told us where a van goes next. this is what makes clash alerts possible.
  function plan(msg) {
    if (!msg?.deviceId || !msg.nextStopId) return [];
    const v = vanOf(String(msg.deviceId));
    const prev = v.plan?.stopId;
    // after = the stop after this one, so we can suggest doing them the other way round
    const after = msg.afterStopId ? { id: msg.afterStopId, name: msg.afterName, lat: msg.afterLat ?? zoneById.get(msg.afterStopId)?.lat, lon: msg.afterLon ?? zoneById.get(msg.afterStopId)?.lon } : null;
    v.plan = { stopId: msg.nextStopId, after: after && typeof after.lat === 'number' ? after : null, ts: msg.timestamp ?? null };
    if (v.last) updateHeading(v, v.last.lat, v.last.lon, v.last.speed);
    const out = [];
    // the plan moved off a zone we warned about. that alone proves nothing: vans finish a stop
    // and move on all the time. it only counts as averted when it matches a command we sent
    // for that warning. anything else just clears the alert, no credit.
    const c = clashes.get(v.id);
    const sent = v.sent;
    if (c && prev === c.zoneId && msg.nextStopId !== c.zoneId) {
      clashes.delete(v.id);
      // and the command has to come first in time: sent at or before the plan change says it happened.
      // no timestamp on either side means we can't prove the order, so no credit.
      const matches = sent && sent.zoneId === c.zoneId && sent.toStopId === msg.nextStopId && before(sent.ts, msg.timestamp);
      if (matches && sent.state === 'confirmed') { v.sent = null; out.push(credit(v, c, msg.nextStopId, msg.timestamp)); }
      // the plan changed before the publish was acknowledged: hold the credit until we know
      else if (matches && sent.state === 'pending') sent.waiting = { c, toStopId: msg.nextStopId, ts: msg.timestamp ?? null };
      else out.push({ type: 'clash_cleared', vehicleId: v.id, zoneId: c.zoneId, why: 'plan changed', ts: msg.timestamp ?? null });
    }
    if (sent && msg.nextStopId === sent.toStopId && !sent.waiting) v.sent = null; // command used up
    return out;
  }

  const before = (a, b) => { const x = Date.parse(a), y = Date.parse(b); return Number.isFinite(x) && Number.isFinite(y) && x <= y; };

  function credit(v, c, toStopId, ts) {
    stats.averted++;
    stats.savedS += c.savedS > 0 ? c.savedS : 0;
    return { type: 'clash_averted', vehicleId: v.id, zoneId: c.zoneId, toStopId, savedS: c.savedS, ts: ts ?? null };
  }

  // commands, in three steps. a reroute/swap is about to be published (pending), then the
  // publish either went through (confirmed) or failed (rejected). credit for a plan change
  // only ever goes to a confirmed command, so a failed publish can never count as a save.
  function command(cmd) {
    if (!cmd?.vehicleId || !cmd.toStopId) return;
    const v = vanOf(String(cmd.vehicleId));
    const c = clashes.get(v.id);
    v.sent = { toStopId: String(cmd.toStopId), zoneId: c?.zoneId ?? null, ts: cmd.ts ?? null, state: 'pending', waiting: null };
  }
  function commandDone(cmd, ok) {
    const v = vans.get(String(cmd?.vehicleId));
    const sent = v?.sent;
    if (!sent || sent.toStopId !== String(cmd.toStopId)) return [];
    const w = sent.waiting;
    if (!ok) {
      v.sent = null;
      return w ? [{ type: 'clash_cleared', vehicleId: v.id, zoneId: w.c.zoneId, why: 'plan changed', ts: w.ts }] : [];
    }
    if (w) { v.sent = null; return [credit(v, w.c, w.toStopId, w.ts)]; }
    sent.state = 'confirmed';
    return [];
  }

  // a command read back off the commands topic. it's on the topic, so it was published: confirmed.
  // this covers commands that never went through our /command (the dashboard's kafka mode).
  // our own /command publishes show up here too and are already tracked, so they're skipped.
  function commandSeen(cmd, nowMs = Date.now()) {
    if (!cmd?.vehicleId || !cmd.toStopId) return [];
    if (cmd.ts && nowMs - Date.parse(cmd.ts) > 5 * 60_000) return []; // old command replayed from the topic
    const v = vanOf(String(cmd.vehicleId)), to = String(cmd.toStopId);
    if (v.sent && v.sent.toStopId === to) return [];
    // a command that turns up after the plan already changed earns nothing: the clash is gone and
    // we can't tell the van moved because of it
    command(cmd);
    return commandDone(cmd, true);
  }

  function addSpotStop(v, lat, lon, durS, ts) {
    if (ignore.some((p) => distM(lat, lon, p.lat, p.lon) <= 120)) return null;
    if (zones.some((z) => distM(lat, lon, z.lat, z.lon) <= z.radiusM + 30)) return null;
    const key = `${Math.round(lat / cfg.spotCell)}:${Math.round(lon / cfg.spotCell)}`;
    let s = spots.get(key);
    if (!s) { s = { id: `spot-${key}`, latSum: 0, lonSum: 0, stops: 0, vans: new Set(), dwellS: 0, found: false }; spots.set(key, s); }
    s.latSum += lat; s.lonSum += lon; s.stops++; s.vans.add(v.id); s.dwellS += durS;
    if (s.vans.size >= cfg.spotMinVans) {
      const first = !s.found;
      s.found = true;
      return {
        type: 'spot_discovered', spotId: s.id, first, ts,
        lat: +(s.latSum / s.stops).toFixed(6), lon: +(s.lonSum / s.stops).toFixed(6),
        stops: s.stops, vans: s.vans.size, avgDwellSec: Math.round(s.dwellS / s.stops),
      };
    }
    return null;
  }

  // takes one raw gps message, returns curbpulse events
  function process(raw) {
    const out = [];
    const ts = Date.parse(raw.timestamp);
    const lat = raw.latitude, lon = raw.longitude, speed = raw.speed ?? 0;
    if (!raw.deviceId || Number.isNaN(ts) || typeof lat !== 'number' || typeof lon !== 'number') return out;

    const v = vanOf(String(raw.deviceId));
    const dtS = v.last ? Math.min(30, Math.max(0, (ts - v.last.ts) / 1000)) : 0;

    updateHeading(v, lat, lon, speed);
    const target = v.plan && zoneById.get(v.plan.stopId);
    out.push({ type: 'position', vehicleId: v.id, ts: raw.timestamp, lat, lon, speed, heading: v.heading?.zoneId ?? null });

    // crawling near its stop but not stopping = driving around looking for space
    if (target && !v.zoneId && speed > 0.5 && speed < cfg.circleKmh && v.heading && v.heading.distM < cfg.circleNearM) {
      stats.circlingS += dtS;
      v.circlingS = (v.circlingS ?? 0) + dtS;
    }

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
      const c = clashes.get(v.id);
      if (c && c.zoneId !== zid) clashes.delete(v.id);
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
          const c = clashes.get(v.id);
          if (c && c.zoneId === v.zoneId) { clashes.delete(v.id); out.push({ type: 'clash_cleared', vehicleId: v.id, zoneId: c.zoneId, why: 'arrived', ts: raw.timestamp }); }
        }
      } else v.stillSince = null;
    }

    // stopped in a zone that's already full = double parked
    if (v.zoneId && v.stoppedAt) {
      const zstate = zs.get(v.zoneId);
      if (zstate.stopped.size > zstate.zone.capacity) {
        const rank = [...zstate.stopped.entries()].sort((a, b) => a[1] - b[1]).findIndex(([id]) => id === v.id);
        if (rank >= zstate.zone.capacity) { stats.doubleParkedS += dtS; v.doubleParkedS = (v.doubleParkedS ?? 0) + dtS; }
      }
    }

    // long stops outside any zone, for finding curbs nobody mapped
    if (!v.zoneId && speed < cfg.stopSpeedKmh) v.freeStillSince ??= { ts, lat, lon };
    else if (v.freeStillSince) {
      const durS = (ts - v.freeStillSince.ts) / 1000;
      if (durS >= cfg.spotMinStopS) {
        const e = addSpotStop(v, v.freeStillSince.lat, v.freeStillSince.lon, durS, raw.timestamp);
        if (e) out.push(e);
      }
      v.freeStillSince = null;
    }

    v.last = { lat, lon, ts, speed };
    return out;
  }

  function avgDwell(zstate) {
    const d = zstate.dwells;
    return d.length ? Math.round(d.reduce((s, x) => s + x.dwellSec, 0) / d.length) : null;
  }

  // vans at a zone over time: the ones parked there now, plus planned arrivals.
  // onlyBefore = only count arrivals earlier than this eta (first come, first served).
  function occupancy(zoneId, nowMs, skipVan = null, onlyBefore = Infinity) {
    const zstate = zs.get(zoneId);
    const dwell = avgDwell(zstate) ?? cfg.dwellGuessS;
    const spans = [];
    for (const [id, since] of zstate.stopped) {
      if (id === skipVan) continue;
      spans.push([0, Math.max(60, dwell - (nowMs - since) / 1000)]); // overstayers: assume they go within a minute
    }
    for (const v of vans.values()) {
      if (v.id === skipVan || v.heading?.zoneId !== zoneId || !v.heading.planned || v.heading.etaS >= onlyBefore) continue;
      spans.push([v.heading.etaS, v.heading.etaS + dwell]);
    }
    const live = (t) => spans.filter(([a, b]) => a <= t && t < b);
    return {
      at: (t) => live(t).length,
      freeAfter: (t) => { const l = live(t); return l.length ? Math.min(...l.map(([, b]) => b - t)) : 0; },
    };
  }

  // the main idea: before a van gets to its stop, check if it'll be full when it arrives
  function findClashes(nowMs) {
    const out = [];
    const ts = new Date(nowMs).toISOString();
    const seen = new Set();
    // earliest arrival gets the space, so walk vans in eta order
    const incoming = [...vans.values()].filter((v) => v.heading?.planned && v.heading.etaS <= cfg.clashLookS).sort((a, b) => a.heading.etaS - b.heading.etaS);
    for (const v of incoming) {
      const zone = zoneById.get(v.heading.zoneId);
      const eta = v.heading.etaS;
      const occ = occupancy(zone.id, nowMs, v.id, eta);
      const busyAtEta = occ.at(eta);
      if (busyAtEta < zone.capacity) continue;

      const waitS = Math.round(occ.freeAfter(eta));
      if (waitS < cfg.minWaitS) continue;
      seen.add(v.id);
      const options = [{ action: 'hold', costS: waitS }];

      // option 1: do the stop after this one first, come back here later
      const after = v.plan.after;
      // not the depot though, going back early isn't a real option
      if (after && after.id !== zone.id && !ignore.some((p) => p.id === after.id)) {
        const here = { lat: v.last.lat, lon: v.last.lon };
        const leg = (a, b) => etaS(distM(a.lat, a.lon, b.lat, b.lon), cfg.cityKmh);
        const extra = leg(here, after) + leg(after, zone) - (leg(here, zone) + leg(zone, after));
        const afterZone = zoneById.get(after.id);
        const afterEta = leg(here, after);
        const room = !afterZone || occupancy(afterZone.id, nowMs, v.id).at(afterEta) < afterZone.capacity;
        if (room) options.push({ action: 'swap', costS: Math.max(0, Math.round(extra)), to: { stopId: after.id, name: afterZone?.name ?? after.name ?? after.id, known: !!afterZone }, extraDriveS: Math.round(extra) });
      }

      // option 2: park at a nearby zone with room and walk
      for (const z of zones) {
        if (z.id === zone.id || distM(z.lat, z.lon, zone.lat, zone.lon) > cfg.altMaxM) continue;
        const altEta = etaS(distM(v.last.lat, v.last.lon, z.lat, z.lon), v.last.speed);
        if (occupancy(z.id, nowMs, v.id).at(altEta) >= z.capacity) continue;
        const walkS = Math.round((distM(z.lat, z.lon, zone.lat, zone.lon) / cfg.walkMps) * 2); // there and back
        const extraDriveS = Math.round(Math.max(0, altEta - eta));
        options.push({ action: 'reroute', costS: extraDriveS + walkS, to: { stopId: z.id, name: z.name, known: true }, extraDriveS, walkS });
      }

      options.sort((a, b) => a.costS - b.costS);
      // stick with the advice we already gave unless something is clearly better (1 min)
      const prevAdvice = clashes.get(v.id);
      const same = prevAdvice?.zoneId === zone.id && options.find((o) => o.action === prevAdvice.action && o.to?.stopId === prevAdvice.to?.stopId);
      const best = same && same.costS - options[0].costS < 60 ? same : options[0];
      const c = {
        type: 'clash_predicted', vehicleId: v.id, zoneId: zone.id, zoneName: zone.name, ts,
        etaS: Math.round(eta), busyAtEta, capacity: zone.capacity, waitS,
        action: best.action, to: best.to ?? null, costS: best.costS, extraDriveS: best.extraDriveS ?? 0, walkS: best.walkS ?? 0,
        savedS: Math.max(0, waitS - best.costS),
        confidence: zs.get(zone.id).dwells.length >= 3 ? 'medium' : 'low',
      };
      const prev = clashes.get(v.id);
      const changed = !prev || prev.zoneId !== c.zoneId || prev.action !== c.action || prev.to?.stopId !== c.to?.stopId;
      if (!prev || prev.zoneId !== c.zoneId) stats.predicted++;
      c.since = prev?.zoneId === c.zoneId ? prev.since : ts;
      clashes.set(v.id, c);
      if (changed) out.push(c);
    }
    // warnings that no longer hold. wait 30 s first so a wobbly eta doesn't flash alerts on and off
    for (const [id, c] of clashes) {
      if (seen.has(id)) { c.okSince = null; continue; }
      c.okSince ??= nowMs;
      if (nowMs - c.okSince < 30_000 && vans.get(id)?.heading?.zoneId === c.zoneId) continue;
      clashes.delete(id);
      out.push({ type: 'clash_cleared', vehicleId: id, zoneId: c.zoneId, why: 'space freed up', ts });
    }
    return out;
  }

  // one zone_state per zone. observed numbers are what we saw, expected is a guess.
  function zoneStates(nowMs) {
    const from = nowMs - cfg.windowS * 1000;
    const res = [];
    for (const zstate of zs.values()) {
      const { zone, stopped, arrivals, dwells } = zstate;
      while (arrivals.length && arrivals[0] < from) arrivals.shift();
      while (dwells.length && dwells[0].ts < from) dwells.shift();

      const vansNow = stopped.size;
      const avgDwellSec = avgDwell(zstate);

      let incoming = 0;
      for (const v of vans.values()) if (v.heading?.zoneId === zone.id && v.heading.etaS <= cfg.windowS) incoming++;

      const dwellGuess = avgDwellSec ?? cfg.dwellGuessS;
      let staying = 0;
      for (const since of stopped.values()) if ((nowMs - since) / 1000 + cfg.windowS / 2 < dwellGuess) staying++;
      const expectedNext15m = staying + incoming;

      // peak vans at once over the next 10 min, from planned arrivals
      const occ = occupancy(zone.id, nowMs);
      let peak10m = 0;
      for (let t = 0; t <= cfg.clashLookS; t += 30) peak10m = Math.max(peak10m, occ.at(t));

      // the arrival sequence the dashboard draws: who is parked (seen) and who is coming (planned).
      // leavesInS and etaS are guesses, the parked list itself is observed.
      const parkedVans = [...stopped.entries()].sort((a, b) => a[1] - b[1]).map(([id, since]) => {
        const forS = Math.max(0, Math.round((nowMs - since) / 1000));
        return { vehicleId: id, forS, leavesInS: Math.max(60, Math.round(dwellGuess - forS)) };
      });
      const arriving = [...vans.values()]
        .filter((v) => v.heading?.zoneId === zone.id && v.heading.planned && v.heading.etaS <= cfg.clashLookS && !stopped.has(v.id))
        .map((v) => ({ vehicleId: v.id, etaS: Math.round(v.heading.etaS) }))
        .sort((a, b) => a.etaS - b.etaS);

      const confidence = Math.min(1, 0.3 + 0.1 * dwells.length);
      const load = Math.max(vansNow, peak10m) / zone.capacity;
      const pressure = load > 1 ? 'high' : load >= 1 ? 'full' : load >= 0.5 ? 'medium' : 'low';

      res.push({
        type: 'zone_state', zoneId: zone.id, name: zone.name, lat: zone.lat, lon: zone.lon, radiusM: zone.radiusM, ts: new Date(nowMs).toISOString(),
        capacity: zone.capacity, vansNow, arrivals15m: arrivals.length, avgDwellSec, incoming, expectedNext15m, peak10m,
        confidence: +confidence.toFixed(2), coverage: dwells.length >= 3 ? 'ok' : 'low', pressure,
        stayS: dwellGuess, parkedVans, arriving,
      });
    }

    const order = { low: 0, medium: 1, full: 2, high: 3 };
    const calmest = [...res].sort((a, b) => order[a.pressure] - order[b.pressure] || a.peak10m - b.peak10m)[0];
    for (const s of res) {
      s.suggestion = s.pressure === 'high' && calmest && calmest.zoneId !== s.zoneId && order[calmest.pressure] < 2
        ? `busy, try ${calmest.name}`
        : s.pressure === 'high' ? 'busy, hold the next van' : s.pressure === 'full' ? 'full, no more vans' : 'ok to send';
    }
    return res;
  }

  function fleetStats(nowMs) {
    let moving = 0, parked = 0;
    for (const v of vans.values()) (v.last?.speed ?? 0) > cfg.stopSpeedKmh ? moving++ : parked++;
    return {
      type: 'fleet_stats', ts: new Date(nowMs).toISOString(), vans: vans.size, moving, parked,
      wastedS: Math.round(stats.circlingS + stats.doubleParkedS), circlingS: Math.round(stats.circlingS), doubleParkedS: Math.round(stats.doubleParkedS),
      savedS: Math.round(stats.savedS), clashesPredicted: stats.predicted, clashesAverted: stats.averted, clashesActive: clashes.size,
      spotsFound: [...spots.values()].filter((s) => s.found).length,
    };
  }

  function snapshot(nowMs) {
    const zonesOut = zoneStates(nowMs);
    return [...zonesOut, ...findClashes(nowMs), fleetStats(nowMs)];
  }

  return { process, plan, command, commandDone, commandSeen, snapshot, vans, zones: zs, clashes, spots };
}
