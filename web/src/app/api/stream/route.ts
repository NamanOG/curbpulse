// the browser's one connection: server-sent events with everything curbpulse says.
// http mode passes the transform's /events through, kafka mode reads the topic itself.
import { hub, snapshotOf } from '@/lib/server/kafka-hub';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300; // hosted functions get cut off, the page just reconnects

const headers = { 'content-type': 'text/event-stream', 'cache-control': 'no-cache, no-transform', connection: 'keep-alive' };

export async function GET(req: Request) {
  const source = process.env.CURBPULSE_SOURCE || 'http';

  if (source === 'http') {
    const base = (process.env.CURBPULSE_HTTP_URL || 'http://localhost:8080').replace(/\/+$/, ''); // the condense url has a path, so no trailing slash
    try {
      const up = await fetch(`${base}/events`, { signal: req.signal, cache: 'no-store' });
      if (!up.ok || !up.body) throw new Error(`upstream ${up.status}`);
      return new Response(up.body, { headers });
    } catch (err) {
      return new Response(`event: down\ndata: ${JSON.stringify({ error: String(err) })}\n\n`, { headers });
    }
  }

  const h = hub();
  const enc = new TextEncoder();
  let cleanup = () => {};
  const body = new ReadableStream({
    async start(ctrl) {
      const send = (s: string) => { try { ctrl.enqueue(enc.encode(s)); } catch { cleanup(); } };
      try { await h.ready; } catch (err) { send(`event: down\ndata: ${JSON.stringify({ error: String(err) })}\n\n`); ctrl.close(); return; }
      send(`event: state\ndata: ${JSON.stringify(snapshotOf(h.state))}\n\n`);
      const l = (e: unknown) => send(`data: ${JSON.stringify(e)}\n\n`);
      h.listeners.add(l);
      const ping = setInterval(() => send(': ping\n\n'), 15000);
      cleanup = () => { clearInterval(ping); h.listeners.delete(l); };
      req.signal.addEventListener('abort', () => { cleanup(); try { ctrl.close(); } catch {} });
    },
    cancel() { cleanup(); },
  });
  return new Response(body, { headers });
}
