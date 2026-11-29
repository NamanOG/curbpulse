// the command path through the http server: a publish that fails must never earn credit
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createEngine } from '../engine.js';
import { createServer } from '../server.js';
import { ZONES } from '../zones.js';

const church = ZONES.find((z) => z.id === 'church-st');
const t0 = Date.parse('2026-11-28T10:00:00Z');
const at = (s) => new Date(t0 + s * 1000).toISOString();
const gps = (id, s, lat, lon, speed) => ({ deviceId: id, timestamp: at(s), latitude: lat, longitude: lon, speed });

function warned() {
  const e = createEngine(ZONES);
  e.process(gps('A', 0, church.lat, church.lon, 0)); e.process(gps('A', 40, church.lat, church.lon, 0));
  e.plan({ deviceId: 'B', nextStopId: 'church-st' });
  e.process(gps('B', 40, church.lat + 0.006, church.lon, 20));
  e.snapshot(t0 + 45_000);
  assert.equal(e.clashes.size, 1);
  return e;
}
// the plan change the generator sends after it acts on a command: a second after now
const moved = (stop = 'mg-rd-metro', ts = new Date(Date.now() + 1000).toISOString()) => ({ deviceId: 'B', nextStopId: stop, timestamp: ts });
const cmd = (ts, stop = 'mg-rd-metro') => ({ type: 'reroute', vehicleId: 'B', toStopId: stop, ts });
const stats = (e) => e.snapshot(t0 + 60_000).find((x) => x.type === 'fleet_stats');

async function post(onCommand, e) {
  const api = createServer({ engine: e, stats: {}, latest: () => [], onCommand });
  await new Promise((r) => api.server.listen(0, r));
  const { port } = api.server.address();
  const res = await fetch(`http://localhost:${port}/command`, { method: 'POST', body: JSON.stringify({ type: 'reroute', vehicleId: 'B', toStopId: 'mg-rd-metro' }) });
  api.server.close();
  return res.status;
}

test('publish fails, then the plan changes anyway: no credit', async () => {
  const e = warned();
  assert.equal(await post(async () => { throw new Error('kafka down'); }, e), 400);
  const out = e.plan(moved());
  assert.equal(out[0].type, 'clash_cleared');
  assert.equal(stats(e).clashesAverted, 0);
  assert.equal(stats(e).savedS, 0);
});

test('plan change races back before the publish fails: still no credit', async () => {
  const e = warned();
  const status = await post(async () => {
    assert.deepEqual(e.plan(moved()), []); // held, not credited yet
    throw new Error('kafka timed out');
  }, e);
  assert.equal(status, 400);
  assert.equal(stats(e).clashesAverted, 0);
  assert.equal(e.clashes.size, 0);
});

test('publish confirmed, then the plan changes: credited once', async () => {
  const e = warned();
  assert.equal(await post(async () => {}, e), 200);
  assert.equal(e.plan(moved())[0].type, 'clash_averted');
  assert.equal(stats(e).clashesAverted, 1);
});

test('plan change races back before the publish is confirmed: credited after confirm', async () => {
  const e = warned();
  assert.equal(await post(async () => { e.plan(moved()); }, e), 200);
  assert.equal(stats(e).clashesAverted, 1);
});


// the dashboard's kafka mode publishes straight to the commands topic and the transform reads it back.
// credit needs the command first, both in the order we read them and by timestamp. anything else fails closed.
test('kafka: command read first, plan change after it: credited once', () => {
  const e = warned();
  const t = Date.now();
  assert.deepEqual(e.commandSeen(cmd(new Date(t).toISOString()), t), []);
  assert.equal(e.plan(moved('mg-rd-metro', new Date(t + 2000).toISOString()))[0].type, 'clash_averted');
  assert.equal(stats(e).clashesAverted, 1);
});

test('kafka: plan change read first, command after it: no credit', () => {
  const e = warned();
  const t = Date.now();
  assert.equal(e.plan(moved('mg-rd-metro', new Date(t).toISOString()))[0].type, 'clash_cleared');
  assert.deepEqual(e.commandSeen(cmd(new Date(t - 2000).toISOString()), t), []); // even with an earlier timestamp
  assert.equal(stats(e).clashesAverted, 0);
  assert.equal(stats(e).savedS, 0);
});

test('kafka: command read first but stamped after the plan change: no credit', () => {
  const e = warned();
  const t = Date.now();
  e.commandSeen(cmd(new Date(t + 5000).toISOString()), t);
  assert.equal(e.plan(moved('mg-rd-metro', new Date(t + 1000).toISOString()))[0].type, 'clash_cleared');
  assert.equal(stats(e).clashesAverted, 0);
});

test('kafka: no timestamp on the plan change or the command: no credit', () => {
  const e1 = warned();
  e1.commandSeen(cmd(new Date().toISOString()));
  assert.equal(e1.plan({ deviceId: 'B', nextStopId: 'mg-rd-metro' })[0].type, 'clash_cleared');
  const e2 = warned();
  e2.commandSeen(cmd(undefined));
  assert.equal(e2.plan(moved())[0].type, 'clash_cleared');
  assert.equal(stats(e1).clashesAverted + stats(e2).clashesAverted, 0);
});

test('http: our own publish read back off the topic is not counted twice', async () => {
  const e = warned();
  assert.equal(await post(async () => {}, e), 200);
  assert.deepEqual(e.commandSeen(cmd(new Date().toISOString())), []);
  e.plan(moved());
  assert.equal(stats(e).clashesAverted, 1);
});

test('http: plan change stamped before the command was sent: no credit', async () => {
  const e = warned();
  assert.equal(await post(async () => {}, e), 200);
  assert.equal(e.plan(moved('mg-rd-metro', new Date(Date.now() - 60_000).toISOString()))[0].type, 'clash_cleared');
  assert.equal(stats(e).clashesAverted, 0);
});

test('kafka: old command replayed from the topic, or one for another stop: no credit', () => {
  const e = warned();
  e.commandSeen(cmd('2026-11-28T09:00:00Z'));
  e.commandSeen(cmd(new Date().toISOString(), 'brigade-rd'));
  assert.equal(e.plan(moved())[0].type, 'clash_cleared');
  assert.equal(stats(e).clashesAverted, 0);
});
