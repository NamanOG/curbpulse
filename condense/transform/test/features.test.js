import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createEngine } from '../engine.js';
import { ZONES } from '../zones.js';

const church = ZONES.find((z) => z.id === 'church-st'); // capacity 1
const t0 = Date.parse('2026-11-28T10:00:00Z');
const at = (s) => new Date(t0 + s * 1000).toISOString();
const gps = (id, s, lat, lon, speed) => ({ deviceId: id, timestamp: at(s), latitude: lat, longitude: lon, speed });
const park = (e, id, z, from = 0) => { e.process(gps(id, from, z.lat, z.lon, 0)); e.process(gps(id, from + 40, z.lat, z.lon, 0)); };

test('van heading to a full zone gets a clash alert before it arrives', () => {
  const e = createEngine(ZONES);
  park(e, 'A', church);                                    // church st (1 space) taken
  e.plan({ deviceId: 'B', nextStopId: 'church-st' });
  e.process(gps('B', 40, church.lat + 0.006, church.lon, 20)); // ~670 m away
  const out = e.snapshot(t0 + 45_000);
  const c = out.find((x) => x.type === 'clash_predicted');
  assert.ok(c, 'expected a clash');
  assert.equal(c.vehicleId, 'B');
  assert.equal(c.zoneId, 'church-st');
  assert.equal(c.busyAtEta, 1);
  assert.ok(c.waitS > 0);
  assert.ok(['reroute', 'hold'].includes(c.action));
});

test('no alert when the zone has room', () => {
  const e = createEngine(ZONES);
  e.plan({ deviceId: 'B', nextStopId: 'church-st' });
  e.process(gps('B', 0, church.lat + 0.006, church.lon, 20));
  assert.ok(!e.snapshot(t0 + 5000).some((x) => x.type === 'clash_predicted'));
});

test('first van to arrive gets the space, the later one gets the alert', () => {
  const e = createEngine(ZONES);
  e.plan({ deviceId: 'NEAR', nextStopId: 'church-st' });
  e.plan({ deviceId: 'FAR', nextStopId: 'church-st' });
  e.process(gps('NEAR', 0, church.lat + 0.002, church.lon, 20));
  e.process(gps('FAR', 0, church.lat + 0.007, church.lon, 20));
  const clashes = e.snapshot(t0 + 1000).filter((x) => x.type === 'clash_predicted');
  assert.deepEqual(clashes.map((c) => c.vehicleId), ['FAR']);
});

test('alert is sent once, not every snapshot', () => {
  const e = createEngine(ZONES);
  park(e, 'A', church);
  e.plan({ deviceId: 'B', nextStopId: 'church-st' });
  e.process(gps('B', 40, church.lat + 0.006, church.lon, 20));
  assert.equal(e.snapshot(t0 + 45_000).filter((x) => x.type === 'clash_predicted').length, 1);
  assert.equal(e.snapshot(t0 + 50_000).filter((x) => x.type === 'clash_predicted').length, 0);
  assert.equal(e.clashes.size, 1);
});

test('a plan change only counts as averted when it follows a command we sent', () => {
  const e = createEngine(ZONES);
  park(e, 'A', church);
  e.plan({ deviceId: 'B', nextStopId: 'church-st' });
  e.process(gps('B', 40, church.lat + 0.006, church.lon, 20));
  e.snapshot(t0 + 45_000);
  e.command({ vehicleId: 'B', toStopId: 'mg-rd-metro', ts: at(46) });
  e.commandDone({ vehicleId: 'B', toStopId: 'mg-rd-metro' }, true);
  const out = e.plan({ deviceId: 'B', nextStopId: 'mg-rd-metro', timestamp: at(50) });
  assert.equal(out[0].type, 'clash_averted');
  const stats = e.snapshot(t0 + 50_000).find((x) => x.type === 'fleet_stats');
  assert.equal(stats.clashesAverted, 1);
  assert.equal(stats.clashesPredicted, 1);
});

test('a plan change nobody asked for clears the alert but takes no credit', () => {
  const e = createEngine(ZONES);
  park(e, 'A', church);
  e.plan({ deviceId: 'B', nextStopId: 'church-st' });
  e.process(gps('B', 40, church.lat + 0.006, church.lon, 20));
  e.snapshot(t0 + 45_000);
  const out = e.plan({ deviceId: 'B', nextStopId: 'mg-rd-metro' }); // normal route progression, no command
  assert.equal(out[0].type, 'clash_cleared');
  assert.equal(e.clashes.size, 0);
  const stats = e.snapshot(t0 + 50_000).find((x) => x.type === 'fleet_stats');
  assert.equal(stats.clashesAverted, 0);
  assert.equal(stats.savedS, 0);
});

test('a command for a different stop does not get credit for an unrelated plan change', () => {
  const e = createEngine(ZONES);
  park(e, 'A', church);
  e.plan({ deviceId: 'B', nextStopId: 'church-st' });
  e.process(gps('B', 40, church.lat + 0.006, church.lon, 20));
  e.snapshot(t0 + 45_000);
  e.command({ vehicleId: 'B', toStopId: 'brigade-rd' });
  e.commandDone({ vehicleId: 'B', toStopId: 'brigade-rd' }, true);
  assert.equal(e.plan({ deviceId: 'B', nextStopId: 'mg-rd-metro' })[0].type, 'clash_cleared');
  assert.equal(e.snapshot(t0 + 50_000).find((x) => x.type === 'fleet_stats').clashesAverted, 0);
});

test('alert clears when the space frees up', () => {
  const e = createEngine(ZONES);
  park(e, 'A', church);
  e.plan({ deviceId: 'B', nextStopId: 'church-st' });
  e.process(gps('B', 40, church.lat + 0.006, church.lon, 20));
  e.snapshot(t0 + 45_000);
  e.process(gps('A', 60, church.lat + 0.004, church.lon, 20)); // A drives off
  e.snapshot(t0 + 65_000);
  const out = e.snapshot(t0 + 100_000);
  assert.ok(out.some((x) => x.type === 'clash_cleared' && x.vehicleId === 'B'));
});

test('second van stopped in a 1-van zone counts as double parked', () => {
  const e = createEngine(ZONES);
  park(e, 'A', church);
  park(e, 'B', church, 10);
  e.process(gps('B', 110, church.lat, church.lon, 0));
  e.process(gps('A', 110, church.lat, church.lon, 0));
  const s = e.snapshot(t0 + 120_000).find((x) => x.type === 'fleet_stats');
  assert.ok(s.doubleParkedS >= 60, `got ${s.doubleParkedS}`);
});

test('crawling around near the stop counts as circling', () => {
  const e = createEngine(ZONES);
  e.plan({ deviceId: 'C', nextStopId: 'church-st' });
  for (let s = 0; s <= 60; s += 5) e.process(gps('C', s, church.lat + 0.0012, church.lon + (s % 10 ? 0.0003 : 0), 6));
  const s = e.snapshot(t0 + 61_000).find((x) => x.type === 'fleet_stats');
  assert.equal(s.circlingS, 60);
});

test('two vans stopping at the same unmapped curb = discovered spot', () => {
  const e = createEngine(ZONES);
  const lat = 12.9790, lon = 77.6000; // not a zone
  let found = null;
  for (const id of ['P', 'Q']) {
    e.process(gps(id, 0, lat, lon, 0));
    e.process(gps(id, 120, lat, lon, 0));
    found = e.process(gps(id, 125, lat + 0.003, lon, 20)).find((x) => x.type === 'spot_discovered') ?? found;
  }
  assert.ok(found);
  assert.equal(found.vans, 2);
  assert.equal(found.stops, 2);
});

test('short stops and the depot are not spots', () => {
  const depot = { lat: 12.98565, lon: 77.60495 };
  const e = createEngine(ZONES, { ignore: [depot] });
  for (const id of ['P', 'Q']) {
    e.process(gps(id, 0, depot.lat, depot.lon, 0));
    e.process(gps(id, 300, depot.lat, depot.lon, 0));
    assert.ok(!e.process(gps(id, 305, depot.lat + 0.003, depot.lon, 20)).some((x) => x.type === 'spot_discovered'));
  }
  const lat = 12.9790, lon = 77.6000;
  for (const id of ['P', 'Q']) {
    e.process(gps(id, 400, lat, lon, 0));
    assert.ok(!e.process(gps(id, 430, lat + 0.003, lon, 20)).some((x) => x.type === 'spot_discovered'));
  }
});

test('zone_state carries the arrival sequence: parked vans seen, planned arrivals in eta order', () => {
  const e = createEngine(ZONES);
  park(e, 'A', church);
  e.plan({ deviceId: 'FAR', nextStopId: 'church-st' });
  e.plan({ deviceId: 'NEAR', nextStopId: 'church-st' });
  e.process(gps('FAR', 40, church.lat + 0.007, church.lon, 20));
  e.process(gps('NEAR', 40, church.lat + 0.002, church.lon, 20));
  const z = e.snapshot(t0 + 45_000).find((x) => x.type === 'zone_state' && x.zoneId === 'church-st');
  assert.deepEqual(z.parkedVans.map((p) => p.vehicleId), ['A']);
  assert.ok(z.parkedVans[0].leavesInS >= 60);
  assert.deepEqual(z.arriving.map((a) => a.vehicleId), ['NEAR', 'FAR']);
});
