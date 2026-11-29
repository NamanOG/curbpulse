import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHandoff } from '../handoff.js';

const T = 1_800_000_000_000;

test('no other writer: quiet for the first 30 s, then writes', () => {
  const h = createHandoff({ src: 'v3', now: T });
  assert.equal(h.writing(T + 1_000), false);
  assert.equal(h.writing(T + 30_001), true);
});

test('old transform still writing: stays quiet, takes over 30 s after it stops', () => {
  const h = createHandoff({ src: 'v3', now: T - 60_000 });
  h.seen({ type: 'zone_state' }, T, T);          // v2 events carry no src
  assert.equal(h.writing(T + 1_000), false);
  h.seen({ type: 'fleet_stats' }, T + 5_000, T + 5_000);
  assert.equal(h.writing(T + 30_000), false);
  assert.equal(h.writing(T + 35_001), true);      // 30 s after v2's last event
});

test('replayed old events and its own events never hold it back', () => {
  const h = createHandoff({ src: 'v3', now: T - 60_000 });
  h.seen({ type: 'zone_state' }, T - 20 * 60_000, T); // from the 30 min backlog
  h.seen({ type: 'zone_state', src: 'v3' }, T, T);
  assert.equal(h.writing(T), true);
});
