import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createEngine } from '../engine.js';
import { ZONES } from '../zones.js';

const zone = ZONES.find((z) => z.id === 'church-st'); // capacity 1
const t0 = Date.parse('2026-11-28T10:00:00Z');
const msg = (id, s, lat, lon, speed) => ({ deviceId: id, timestamp: new Date(t0 + s * 1000).toISOString(), latitude: lat, longitude: lon, speed });

test('van stops in a zone, then leaves with the right dwell', () => {
  const e = createEngine(ZONES);
  const types = [];
  types.push(...e.process(msg('V1', 0, 12.9800, 77.6031, 20)).map((x) => x.type));   // far away
  types.push(...e.process(msg('V1', 10, zone.lat, zone.lon, 0)).map((x) => x.type));  // arrives
  types.push(...e.process(msg('V1', 50, zone.lat, zone.lon, 0)).map((x) => x.type));  // still there 40s later
  const left = e.process(msg('V1', 250, 12.9800, 77.6031, 20));
  assert.ok(types.includes('zone_entered'));
  assert.ok(types.includes('zone_stopped'));
  const l = left.find((x) => x.type === 'zone_left');
  assert.equal(l.zoneId, 'church-st');
  assert.equal(l.dwellSec, 240);
});

test('driving through a zone is not a stop', () => {
  const e = createEngine(ZONES);
  e.process(msg('V2', 0, zone.lat, zone.lon, 15));
  const out = e.process(msg('V2', 4, 12.9800, 77.6031, 15));
  assert.ok(!out.some((x) => x.type === 'zone_stopped' || x.type === 'zone_left'));
});

test('two vans stopped at a 1-van zone = high pressure, suggests another zone', () => {
  const e = createEngine(ZONES);
  for (const id of ['A', 'B']) { e.process(msg(id, 0, zone.lat, zone.lon, 0)); e.process(msg(id, 40, zone.lat, zone.lon, 0)); }
  const s = e.snapshot(t0 + 60_000).find((x) => x.zoneId === 'church-st');
  assert.equal(s.vansNow, 2);
  assert.equal(s.pressure, 'high');
  assert.match(s.suggestion, /^busy, try /);
  assert.equal(s.coverage, 'low');
});

test('van driving towards a zone counts as incoming', () => {
  const e = createEngine(ZONES);
  e.process(msg('C', 0, zone.lat + 0.005, zone.lon, 25));
  e.process(msg('C', 2, zone.lat + 0.0048, zone.lon, 25));
  const s = e.snapshot(t0 + 3000).find((x) => x.zoneId === 'church-st');
  assert.equal(s.incoming, 1);
});

test('bad messages are ignored', () => {
  const e = createEngine(ZONES);
  assert.deepEqual(e.process({ deviceId: 'X', timestamp: 'nope', latitude: 1, longitude: 2 }), []);
});
