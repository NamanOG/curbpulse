// dispatcher accepted a suggestion: tell the van. ends up on glyphcode_dispatch_commands either way.
import { hub } from '@/lib/server/kafka-hub';

export const runtime = 'nodejs';

export async function POST(req: Request) {
  const cmd = await req.json().catch(() => null);
  if (!cmd || cmd.type !== 'reroute' || typeof cmd.vehicleId !== 'string' || typeof cmd.toStopId !== 'string') {
    return Response.json({ ok: false, error: 'need type reroute, vehicleId, toStopId' }, { status: 400 });
  }
  const msg = { type: 'reroute', vehicleId: cmd.vehicleId, toStopId: cmd.toStopId, ts: new Date().toISOString(), by: 'dashboard' };

  if ((process.env.CURBPULSE_SOURCE || 'http') === 'http') {
    const base = (process.env.CURBPULSE_HTTP_URL || 'http://localhost:8080').replace(/\/+$/, ''); // the condense url has a path, so no trailing slash
    const r = await fetch(`${base}/command`, { method: 'POST', body: JSON.stringify(msg), headers: { 'content-type': 'application/json' } }).catch(() => null);
    return Response.json({ ok: !!r?.ok }, { status: r?.ok ? 200 : 502 });
  }

  const h = hub();
  await h.ready;
  await h.producer.send({ topic: process.env.COMMANDS_TOPIC || 'glyphcode_dispatch_commands', messages: [{ key: msg.vehicleId, value: JSON.stringify(msg) }] });
  return Response.json({ ok: true });
}
