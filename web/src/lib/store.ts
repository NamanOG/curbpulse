// keeps the dashboard's picture of the street up to date from the event stream
import { roughMin as mins } from './format';
import type { Clash, CurbEvent, FleetStats, LogLine, Outcome, Snapshot, Spot, Van, ZoneState } from './types';

export type State = {
  zones: Record<string, ZoneState>;
  vans: Record<string, Van>;
  clashes: Record<string, Clash>;
  spots: Record<string, Spot>;
  stats: FleetStats | null;
  log: LogLine[];
  outcomes: Record<string, Outcome>; // by vehicle, last way a warning ended
  lastEventAt: number | null;
};

export const empty: State = { zones: {}, vans: {}, clashes: {}, spots: {}, stats: null, log: [], outcomes: {}, lastEventAt: null };

const byKey = <T,>(list: T[], key: (t: T) => string) => Object.fromEntries(list.map((x) => [key(x), x]));

export function fromSnapshot(s: Snapshot): State {
  return {
    zones: byKey(s.zones, (z) => z.zoneId),
    vans: byKey(s.vans, (v) => v.vehicleId),
    clashes: byKey(s.clashes.map((c) => ({ ...c, seenAt: Date.now() })), (c) => c.vehicleId),
    spots: byKey(s.spots, (p) => p.spotId),
    stats: s.stats,
    log: [],
    outcomes: {},
    lastEventAt: Date.now(),
  };
}


function addLog(log: LogLine[], line: LogLine) {
  return [{ ...line, at: Date.now() }, ...log].slice(0, 40);
}

export function apply(st: State, e: CurbEvent): State {
  const next = { ...st, lastEventAt: Date.now() };
  switch (e.type) {
    case 'position': {
      const prev = st.vans[e.vehicleId];
      next.vans = { ...st.vans, [e.vehicleId]: { ...prev, vehicleId: e.vehicleId, lat: e.lat, lon: e.lon, speed: e.speed, heading: e.heading, zoneId: prev?.zoneId ?? null, ts: e.ts } };
      return next;
    }
    case 'zone_entered':
    case 'zone_left': {
      const prev = st.vans[e.vehicleId];
      if (prev) next.vans = { ...st.vans, [e.vehicleId]: { ...prev, zoneId: e.type === 'zone_entered' ? e.zoneId : null } };
      return next;
    }
    case 'zone_stopped': {
      const z = st.zones[e.zoneId];
      next.log = addLog(st.log, { id: `${e.vehicleId}-${e.ts}`, ts: e.ts, kind: 'stop', text: `${e.vehicleId} stopped at ${z?.name ?? e.zoneId}` });
      return next;
    }
    case 'zone_state':
      next.zones = { ...st.zones, [e.zoneId]: e };
      return next;
    case 'fleet_stats':
      next.stats = e;
      return next;
    case 'clash_predicted': {
      const isNew = st.clashes[e.vehicleId]?.zoneId !== e.zoneId;
      next.clashes = { ...st.clashes, [e.vehicleId]: { ...e, seenAt: Date.now() } };
      if (isNew) next.log = addLog(st.log, { id: `c-${e.vehicleId}-${e.ts}`, ts: e.ts, kind: 'clash', text: `${e.vehicleId} predicted to find ${e.zoneName} full on arrival, expected wait about ${mins(e.waitS)}` });
      return next;
    }
    case 'clash_cleared': {
      const { [e.vehicleId]: was, ...rest } = st.clashes;
      next.clashes = rest;
      if (was) {
        const moved = e.why === 'plan changed';
        next.outcomes = { ...st.outcomes, [e.vehicleId]: { vehicleId: e.vehicleId, zoneId: e.zoneId, zoneName: was.zoneName, kind: moved ? 'moved-on' : 'cleared', at: Date.now() } };
        if (moved) next.log = addLog(st.log, { id: `m-${e.vehicleId}-${e.ts}`, ts: e.ts ?? new Date().toISOString(), kind: 'stop', text: `${e.vehicleId} plan moved off ${was.zoneName} without a command from here, warning closed` });
      }
      return next;
    }
    case 'clash_averted': {
      const { [e.vehicleId]: was, ...rest } = st.clashes;
      next.clashes = rest;
      const to = was?.to?.name ?? e.toStopId;
      next.outcomes = { ...st.outcomes, [e.vehicleId]: { vehicleId: e.vehicleId, zoneId: e.zoneId, zoneName: was?.zoneName ?? e.zoneId, kind: 'plan-changed', toStopId: e.toStopId, savedS: e.savedS, at: Date.now() } };
      next.log = addLog(st.log, { id: `a-${e.vehicleId}-${e.ts}`, ts: e.ts ?? new Date().toISOString(), kind: 'averted', text: `${e.vehicleId} plan changed after the command: ${was?.action === 'reroute' ? `parks at ${to} instead of` : `does ${to} before`} ${was?.zoneName ?? e.zoneId}${e.savedS > 0 ? `, predicted to save about ${mins(e.savedS)}` : ''}` });
      return next;
    }
    case 'spot_discovered': {
      next.spots = { ...st.spots, [e.spotId]: e };
      if (e.first) next.log = addLog(st.log, { id: `s-${e.spotId}`, ts: new Date().toISOString(), kind: 'spot', text: `${e.vans} vans have stopped at the same place outside any mapped zone` });
      return next;
    }
    default:
      return st;
  }
}
