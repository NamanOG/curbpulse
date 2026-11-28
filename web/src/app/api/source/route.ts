// tells the ui where its data comes from, so it can label it honestly
export const dynamic = 'force-dynamic';

export async function GET() {
  const source = process.env.CURBPULSE_SOURCE || 'http';
  if (source === 'kafka') return Response.json({ source, label: 'Condense Kafka', live: true });
  const base = (process.env.CURBPULSE_HTTP_URL || 'http://localhost:8080').replace(/\/+$/, ''); // the condense url has a path, so no trailing slash
  const health = await fetch(`${base}/health`, { cache: 'no-store' }).then((r) => r.json()).catch(() => null);
  const local = health?.mode === 'local-demo';
  return Response.json({ source, label: local ? 'Local simulation' : 'Condense transform', live: !local, up: !!health });
}
