// small things worked out in the browser from what the stream already sends.
// nothing here changes the data, it only names and measures it.
import type { State } from './store';
import type { Spot, Van, ZoneState } from './types';

export type Selection = { kind: 'van' | 'zone' | 'curb'; id: string } | null;

const R = 6371000;
const rad = (d: number) => (d * Math.PI) / 180;
export function distM(aLat: number, aLon: number, bLat: number, bLon: number) {
  const dLat = rad(bLat - aLat), dLon = rad(bLon - aLon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(aLat)) * Math.cos(rad(bLat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

const WINDS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
export function direction(fromLat: number, fromLon: number, toLat: number, toLon: number) {
  const y = Math.sin(rad(toLon - fromLon)) * Math.cos(rad(toLat));
  const x = Math.cos(rad(fromLat)) * Math.sin(rad(toLat)) - Math.sin(rad(fromLat)) * Math.cos(rad(toLat)) * Math.cos(rad(toLon - fromLon));
  const deg = ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
  return WINDS[Math.round(deg / 45) % 8];
}

// same rule as the transform: distance over speed, but never slower than 15 km/h in the city
export function etaS(v: Van, z: ZoneState) {
  return distM(v.lat, v.lon, z.lat, z.lon) / (Math.max(v.speed, 15) / 3.6);
}

export const STOPPED_KMH = 3; // same threshold as the transform
export const isStopped = (v: Van) => v.speed < STOPPED_KMH;

// numbered in the order they were found, so "Curb 2" stays "Curb 2"
export function curbs(st: State): { spot: Spot; n: number; near: ZoneState | null; nearM: number; dir: string }[] {
  const zones = Object.values(st.zones);
  return Object.values(st.spots).map((spot, i) => {
    let near: ZoneState | null = null, nearM = Infinity;
    for (const z of zones) { const d = distM(spot.lat, spot.lon, z.lat, z.lon); if (d < nearM) { near = z; nearM = d; } }
    return { spot, n: i + 1, near, nearM, dir: near ? direction(near.lat, near.lon, spot.lat, spot.lon) : '' };
  });
}

export function curbPlace(c: { near: ZoneState | null; nearM: number; dir: string }) {
  if (!c.near) return 'Outside all mapped zones';
  return `${Math.round(c.nearM / 10) * 10} m ${c.dir} of ${c.near.name}`;
}

export type VanState =
  | { kind: 'conflict'; zone: string }
  | { kind: 'in-zone'; zone: string }
  | { kind: 'heading'; zone: string; etaS: number | null }
  | { kind: 'stopped' }
  | { kind: 'moving' };

export function vanState(st: State, v: Van): VanState {
  const c = st.clashes[v.vehicleId];
  if (c) return { kind: 'conflict', zone: c.zoneName };
  const inZone = v.zoneId ? st.zones[v.zoneId] : null;
  if (inZone && isStopped(v)) return { kind: 'in-zone', zone: inZone.name };
  const to = v.heading ? st.zones[v.heading] : null;
  if (to) return { kind: 'heading', zone: to.name, etaS: etaS(v, to) };
  return isStopped(v) ? { kind: 'stopped' } : { kind: 'moving' };
}

// vans whose next stop is this zone, soonest first
export function approaching(st: State, zoneId: string) {
  const z = st.zones[zoneId];
  if (!z) return [];
  return Object.values(st.vans)
    .filter((v) => v.heading === zoneId && v.zoneId !== zoneId)
    .map((v) => ({ v, etaS: etaS(v, z), conflict: st.clashes[v.vehicleId]?.zoneId === zoneId }))
    .sort((a, b) => a.etaS - b.etaS);
}

// stop ids that aren't zones ("st-marks-rd") still need a readable name
export function stopName(st: State, id: string | null | undefined, fallback?: string) {
  if (!id) return fallback ?? '';
  if (st.zones[id]) return st.zones[id].name;
  if (fallback) return fallback;
  return id.split('-').map((w) => (w === 'rd' ? 'Road' : w === 'st' ? 'Street' : w[0].toUpperCase() + w.slice(1))).join(' ');
}

// ---- the bay schedule ----
// first come, first served over the next 10 min, the same rule the transform uses.
// parked vans are seen; when they leave and when the others arrive are guesses.
export const HORIZON_S = 600;
export type Block = { vehicleId: string; from: number; to: number; kind: 'stay' | 'arrive' | 'wait' };
export type Arrival = { vehicleId: string; etaS: number; bay: number | null; waitS: number; conflict: boolean };
export type Schedule = { lanes: { parked: string | null; blocks: Block[] }[]; extraParked: string[]; waits: Block[]; arrivals: Arrival[] };

export function schedule(st: State, z: ZoneState): Schedule | null {
  if (!z.parkedVans || !z.arriving) return null; // older transform, no sequence to draw
  const stay = z.stayS ?? z.avgDwellSec ?? 300;
  const lanes = Array.from({ length: z.capacity }, () => ({ parked: null as string | null, blocks: [] as Block[], freeAt: 0 }));
  const extraParked: string[] = [];
  z.parkedVans.forEach((p, i) => {
    const l = lanes[i];
    if (!l) { extraParked.push(p.vehicleId); return; }
    l.parked = p.vehicleId;
    l.blocks.push({ vehicleId: p.vehicleId, from: 0, to: p.leavesInS, kind: 'stay' });
    l.freeAt = p.leavesInS;
  });
  const waits: Block[] = [];
  const arrivals: Arrival[] = [];
  for (const a of z.arriving) {
    const conflict = st.clashes[a.vehicleId]?.zoneId === z.zoneId;
    if (!lanes.length) { arrivals.push({ ...a, bay: null, waitS: 0, conflict }); continue; }
    let li = 0;
    lanes.forEach((l, i) => { if (l.freeAt < lanes[li].freeAt) li = i; });
    const l = lanes[li];
    const start = Math.max(a.etaS, l.freeAt);
    const waitS = start - a.etaS;
    if (waitS > 0) waits.push({ vehicleId: a.vehicleId, from: a.etaS, to: start, kind: 'wait' });
    l.blocks.push({ vehicleId: a.vehicleId, from: start, to: start + stay, kind: 'arrive' });
    l.freeAt = start + stay;
    arrivals.push({ vehicleId: a.vehicleId, etaS: a.etaS, bay: li + 1, waitS, conflict });
  }
  return { lanes: lanes.map(({ parked, blocks }) => ({ parked, blocks })), extraParked, waits, arrivals };
}
