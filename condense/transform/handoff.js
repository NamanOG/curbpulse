// one writer on the output topic at a time.
// a new transform reads the output topic too. while it sees fresh events from another writer
// (the old transform), it keeps quiet: it still builds its state and serves http, it just doesn't
// write. once the other writer has been silent for windowMs it takes over. so during a cutover
// there's a short gap in the topic, never two copies of the same event.
// it also starts quiet for windowMs, so it has time to read the topic and spot an older writer.
//
// and it stays quiet until it has read the output topic up to where it ended when we started
// (behind()). otherwise, replaying a long backlog, it can't see the other writer's fresh events
// yet and thinks nobody is writing. that's how v3 wrote ~7.8k duplicates on its first start.
export function createHandoff({ src, windowMs = 30_000, now = Date.now() }) {
  let otherAt = now;
  let left = null; // partition -> last offset we still have to read. null = not known yet
  return {
    // ends: { [partition]: offset } still to read, see toRead(). {} = nothing to catch up on.
    behind(ends) { left = new Map(Object.entries(ends).map(([p, o]) => [String(p), Number(o)])); },
    // e = an event read off the output topic, at = the kafka message time (ms)
    seen(e, at, now = Date.now(), partition, offset) {
      if (left && partition != null && Number(offset) >= (left.get(String(partition)) ?? -1)) left.delete(String(partition));
      if (e?.src === src) return;                 // our own write coming back
      if (!Number.isFinite(at) || now - at > windowMs) return; // old, from a replay
      otherAt = Math.max(otherAt, at);
    },
    caughtUp() { return left !== null && left.size === 0; },
    writing(now = Date.now()) { return this.caughtUp() && now - otherAt > windowMs; },
  };
}

// what's left to read per partition. high = the topic's offsets ({partition, high, low}),
// done = our group's committed offsets (-1 or missing = none yet). where we have no usable
// commit we start at the beginning if fromBeginning, otherwise at the end (nothing to read).
export function toRead(high, done, fromBeginning) {
  const ends = {};
  for (const { partition, high: h, low } of high) {
    const end = Number(h), start = Number(low ?? 0);
    if (end <= start) continue;                                   // empty partition
    const c = Number(done.find((d) => d.partition === partition)?.offset ?? -1);
    if (c >= end) continue;                                       // already read it all
    if ((c < 0 || c < start) && !fromBeginning) continue;         // we'll start at the end
    ends[partition] = end - 1;                                    // last offset there is now
  }
  return ends;
}
