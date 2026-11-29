// the transform's own counters, for the "Live pipeline" view. read from its /health endpoint in Condense,
// passed through as numbers only: no hostnames, urls or credentials reach the browser.
export const dynamic = 'force-dynamic';

const KEYS = ['in', 'used', 'outOfArea', 'bad', 'plans', 'out', 'held', 'commands', 'vans'] as const;

export async function GET() {
  const source = process.env.CURBPULSE_SOURCE || 'http';
  const at = new Date().toISOString();
  if (source === 'kafka') return Response.json({ at, up: null, note: 'Reading Kafka directly, the transform counters are not available here.' });
  const base = (process.env.CURBPULSE_HTTP_URL || 'http://localhost:8080').replace(/\/+$/, '');
  const h = await fetch(`${base}/health`, { cache: 'no-store', signal: AbortSignal.timeout(6000) }).then((r) => r.json()).catch(() => null);
  if (!h) return Response.json({ at, up: false });
  const counts = Object.fromEntries(KEYS.map((k) => [k, typeof h[k] === 'number' ? h[k] : null]));
  return Response.json({
    at, up: h.ok === true, local: h.mode === 'local-demo',
    writing: typeof h.writing === 'boolean' ? h.writing : null,
    startedAt: typeof h.startedAt === 'string' ? h.startedAt : null,
    counts,
  });
}
