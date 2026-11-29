// small http server the dashboard can read from: /health, /state, /events (SSE), POST /command.
// used by index.js in condense and by scripts/local-demo.mjs on a laptop.
import http from 'node:http';

export function createServer({ engine, stats, latest, onCommand }) {
  const clients = new Set();

  // everything a fresh dashboard needs to draw the current picture
  function state() {
    const vans = [...engine.vans.values()].filter((v) => v.last).map((v) => ({
      vehicleId: v.id, lat: v.last.lat, lon: v.last.lon, speed: v.last.speed, zoneId: v.zoneId,
      heading: v.heading?.zoneId ?? null, plan: v.plan?.stopId ?? null, ts: new Date(v.last.ts).toISOString(),
    }));
    const spots = [...engine.spots.values()].filter((s) => s.found).map((s) => ({
      type: 'spot_discovered', spotId: s.id, lat: +(s.latSum / s.stops).toFixed(6), lon: +(s.lonSum / s.stops).toFixed(6),
      stops: s.stops, vans: s.vans.size, avgDwellSec: Math.round(s.dwellS / s.stops),
    }));
    return { zones: latest().filter((e) => e.type === 'zone_state'), stats: latest().find((e) => e.type === 'fleet_stats') ?? null, clashes: [...engine.clashes.values()], vans, spots };
  }

  function push(e) {
    const line = `data: ${JSON.stringify(e)}\n\n`;
    for (const res of clients) res.write(line);
  }

  const server = http.createServer((req, res) => {
    res.setHeader('access-control-allow-origin', '*');
    res.setHeader('access-control-allow-headers', 'content-type');
    if (req.method === 'OPTIONS') return res.end();
    if (req.url === '/health') return res.end(JSON.stringify({ ok: true, ...stats, vans: engine.vans.size, sseClients: clients.size }));
    if (req.url === '/state') { res.setHeader('content-type', 'application/json'); return res.end(JSON.stringify(state())); }
    if (req.url === '/events') {
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive' });
      res.write(`event: state\ndata: ${JSON.stringify(state())}\n\n`);
      clients.add(res);
      const ping = setInterval(() => res.write(': ping\n\n'), 15000);
      req.on('close', () => { clearInterval(ping); clients.delete(res); });
      return;
    }
    if (req.url === '/command' && req.method === 'POST' && onCommand) {
      let body = '';
      req.on('data', (c) => { body += c; if (body.length > 4096) req.destroy(); });
      req.on('end', async () => {
        try {
          const cmd = JSON.parse(body);
          if (cmd.type !== 'reroute' || !cmd.vehicleId || !cmd.toStopId) throw new Error('need type reroute, vehicleId, toStopId');
          const msg = { type: 'reroute', vehicleId: String(cmd.vehicleId), toStopId: String(cmd.toStopId), ts: new Date().toISOString(), by: 'dashboard' };
          // tell the engine first, so a plan change that races back can be matched to it,
          // but it only earns credit once the publish is confirmed below
          engine.command?.(msg);
          try { await onCommand(msg); } catch (err) { (engine.commandDone?.(msg, false) ?? []).forEach(push); throw err; }
          (engine.commandDone?.(msg, true) ?? []).forEach(push);
          res.end(JSON.stringify({ ok: true }));
        } catch (err) { res.statusCode = 400; res.end(JSON.stringify({ ok: false, error: err.message })); }
      });
      return;
    }
    res.statusCode = 404; res.end('not found');
  });

  return { server, push, state };
}
