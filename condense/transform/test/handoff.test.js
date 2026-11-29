import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHandoff, toRead } from '../handoff.js';

const T = 1_800_000_000_000;

test('no other writer: quiet for the first 30 s, then writes', () => {
  const h = createHandoff({ src: 'v3', now: T });
  h.behind({});
  assert.equal(h.writing(T + 1_000), false);
  assert.equal(h.writing(T + 30_001), true);
});

test('old transform still writing: stays quiet, takes over 30 s after it stops', () => {
  const h = createHandoff({ src: 'v3', now: T - 60_000 });
  h.behind({});
  h.seen({ type: 'zone_state' }, T, T);          // v2 events carry no src
  assert.equal(h.writing(T + 1_000), false);
  h.seen({ type: 'fleet_stats' }, T + 5_000, T + 5_000);
  assert.equal(h.writing(T + 30_000), false);
  assert.equal(h.writing(T + 35_001), true);      // 30 s after v2's last event
});

test('replayed old events and its own events never hold it back', () => {
  const h = createHandoff({ src: 'v3', now: T - 60_000 });
  h.behind({});
  h.seen({ type: 'zone_state' }, T - 20 * 60_000, T); // from the 30 min backlog
  h.seen({ type: 'zone_state', src: 'v3' }, T, T);
  assert.equal(h.writing(T), true);
});

test('still replaying the output topic: quiet, even though nothing fresh has shown up yet', () => {
  const h = createHandoff({ src: 'v3', now: T - 60_000 });
  h.behind({ 0: 500, 1: 300 });
  h.seen({ type: 'zone_state' }, T - 20 * 60_000, T, 0, 100);  // old backlog only
  assert.equal(h.writing(T), false);                            // the 7.8k-duplicates case
  h.seen({ type: 'zone_state' }, T - 1_000, T, 0, 500);         // partition 0 read to the end, v2 is live
  h.seen({ type: 'zone_state' }, T - 1_000, T, 1, 300);
  assert.equal(h.caughtUp(), true);
  assert.equal(h.writing(T + 10_000), false);                   // v2 seen 11 s ago
  assert.equal(h.writing(T + 29_001), true);                    // 30 s after v2 went quiet
});

test('offsets never known: never writes', () => {
  const h = createHandoff({ src: 'v3', now: T - 60_000 });
  assert.equal(h.writing(T), false);
});

test('toRead: what is left to read per partition', () => {
  const high = [{ partition: 0, low: '0', high: '501' }, { partition: 1, low: '10', high: '10' }, { partition: 2, low: '0', high: '50' }];
  // new group, replaying: read each non-empty partition to its last offset
  assert.deepEqual(toRead(high, [], true), { 0: 500, 2: 49 });
  // new group, starting at the end: nothing to catch up on
  assert.deepEqual(toRead(high, [], false), {});
  // restart with commits: partition 2 already read to the end
  assert.deepEqual(toRead(high, [{ partition: 0, offset: '400' }, { partition: 2, offset: '50' }], false), { 0: 500 });
});
