// the official simulator and our generator send different shapes.
// turn both into what the engine reads: deviceId, timestamp (ISO), latitude, longitude, speed.
// returns null for anything we can't use.

import { distM } from './engine.js';

export function normalize(msg) {
  if (!msg || typeof msg !== 'object') return null;

  // our generator
  if (msg.deviceId) {
    return { deviceId: String(msg.deviceId), timestamp: msg.timestamp, latitude: msg.latitude, longitude: msg.longitude, speed: msg.speed ?? 0, source: msg.source ?? 'unknown' };
  }

  // condense data simulator (telematics), seen live on 28 Nov:
  // vehicleId, timestamp (epoch seconds), location {lat, lon}, speed, ignition "on"/"off", ...
  if (msg.vehicleId && msg.location) {
    const t = Number(msg.timestamp);
    if (!Number.isFinite(t)) return null;
    return { deviceId: String(msg.vehicleId), timestamp: new Date(t * 1000).toISOString(), latitude: msg.location.lat, longitude: msg.location.lon, speed: msg.speed ?? 0, source: 'condense-sim' };
  }
  return null;
}

// the simulator jumps all over the planet, so only keep points near our zones
export function inArea(n, zones, maxM = 15000) {
  if (typeof n.latitude !== 'number' || typeof n.longitude !== 'number') return false;
  return zones.some((z) => distM(n.latitude, n.longitude, z.lat, z.lon) <= maxM);
}
