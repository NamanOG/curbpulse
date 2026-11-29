// one writer on the output topic at a time.
// a new transform reads the output topic too. while it sees fresh events from another writer
// (the old transform), it keeps quiet: it still builds its state and serves http, it just doesn't
// write. once the other writer has been silent for windowMs it takes over. so during a cutover
// there's a short gap in the topic, never two copies of the same event.
// it also starts quiet for windowMs, so it has time to read the topic and spot an older writer.
export function createHandoff({ src, windowMs = 30_000, now = Date.now() }) {
  let otherAt = now;
  return {
    // e = an event read off the output topic, at = the kafka message time (ms)
    seen(e, at, now = Date.now()) {
      if (e?.src === src) return;                 // our own write coming back
      if (!Number.isFinite(at) || now - at > windowMs) return; // old, from a replay
      otherAt = Math.max(otherAt, at);
    },
    writing(now = Date.now()) { return now - otherAt > windowMs; },
  };
}
