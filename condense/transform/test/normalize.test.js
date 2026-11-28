import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { normalize, inArea } from '../normalize.js';
import { ZONES } from '../zones.js';

test('generator message passes through', () => {
  const n = normalize({ deviceId: 'VAN-01', timestamp: '2026-11-28T10:30:00.000Z', latitude: 12.98215, longitude: 77.6083, speed: 0, source: 'curbpulse-sim' });
  assert.equal(n.deviceId, 'VAN-01');
  assert.ok(inArea(n, ZONES));
});

test('real simulator samples are parsed but fall outside the city', () => {
  const lines = readFileSync(new URL('../../../samples/telemetry_raw.jsonl', import.meta.url), 'utf8').trim().split('\n');
  for (const l of lines) {
    const n = normalize(JSON.parse(l));
    assert.ok(n.deviceId && n.timestamp.endsWith('Z'));
    assert.equal(inArea(n, ZONES), false);
  }
});

test('junk is dropped', () => {
  assert.equal(normalize({ foo: 1 }), null);
  assert.equal(normalize(null), null);
});
