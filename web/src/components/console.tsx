'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useCurbStream } from '@/lib/use-curb-stream';
import { ago } from '@/lib/format';
import type { Clash } from '@/lib/types';
import { StreetMap } from './street-map';
import { Numbers } from './numbers';
import { ClashQueue } from './clash-queue';
import { ZoneList } from './zone-list';
import { Activity } from './activity';
import { AutoSwitch } from './auto-switch';

type Source = { source: string; label: string; live: boolean };

export function Console() {
  const { state, link } = useCurbStream();
  const [source, setSource] = useState<Source | null>(null);
  const [focus, setFocus] = useState<string | null>(null);
  const [auto, setAuto] = useState(false);
  const [sending, setSending] = useState<Record<string, boolean>>({});
  const [now, setNow] = useState(() => Date.now());
  const sent = useRef(new Set<string>());

  useEffect(() => { fetch('/api/source').then((r) => r.json()).then(setSource).catch(() => {}); }, [link]);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);

  const send = useCallback(async (c: Clash) => {
    if (!c.to) return;
    setSending((s) => ({ ...s, [c.vehicleId]: true }));
    try {
      await fetch('/api/command', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ type: 'reroute', vehicleId: c.vehicleId, toStopId: c.to.stopId }) });
    } finally {
      setTimeout(() => setSending((s) => { const { [c.vehicleId]: _, ...rest } = s; return rest; }), 4000);
    }
  }, []);

  const clashes = useMemo(() => Object.values(state.clashes).sort((a, b) => a.etaS - b.etaS), [state.clashes]);

  // auto mode: send every suggestion that has somewhere to go, once
  useEffect(() => {
    if (!auto) return;
    for (const c of clashes) {
      const key = `${c.vehicleId}:${c.zoneId}:${c.to?.stopId}`;
      if (c.to && c.action !== 'hold' && !sent.current.has(key)) { sent.current.add(key); send(c); }
    }
  }, [auto, clashes, send]);

  const vans = Object.keys(state.vans).length;

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-asphalt text-fg max-lg:h-auto max-lg:min-h-dvh max-lg:overflow-visible">
      <header className="flex h-12 shrink-0 items-center gap-4 border-b border-line px-4">
        <div className="flex items-center gap-2.5">
          <span aria-hidden className="kerb-stripes block h-3.5 w-6 rounded-[2px]" />
          <span className="text-[15px] font-semibold tracking-tight">CurbPulse</span>
        </div>
        <span className="text-[13px] text-fg-subtle max-sm:hidden">Bengaluru Central · {vans} vans</span>
        <div className="ml-auto flex items-center gap-2 text-[12px]">
          <LinkDot link={link} />
          <span className="text-fg-muted max-sm:hidden">{link === 'live' ? `${source?.label ?? 'Live'} · ${ago(state.lastEventAt, now)}` : link === 'down' ? 'Stream down, retrying' : 'Connecting'}</span>
          {source && !source.live && <span className="rounded border border-line-strong px-1.5 py-0.5 text-[11px] text-fg-subtle">simulated<span className="max-sm:hidden"> data</span></span>}
        </div>
      </header>

      <div className="flex min-h-0 flex-1 max-lg:flex-col">
        <main className="relative min-h-0 flex-1 max-lg:h-[58dvh] max-lg:flex-none">
          <StreetMap state={state} focus={focus} onPick={setFocus} />
          <Legend />
        </main>

        <aside className="flex w-[400px] shrink-0 flex-col border-l border-line bg-asphalt-2 max-lg:w-full max-lg:border-l-0 max-lg:border-t">
          <Numbers stats={state.stats} />
          <div className="min-h-0 flex-1 overflow-y-auto max-lg:overflow-visible">
            <section aria-labelledby="clash-h" className="border-b border-line px-4 pb-4 pt-3">
              <div className="mb-2.5 flex items-center justify-between">
                <h2 id="clash-h" className="text-[13px] font-semibold">Curb clashes ahead <span className="num ml-1 text-fg-subtle">{clashes.length}</span></h2>
                <AutoSwitch checked={auto} onChange={setAuto} />
              </div>
              <ClashQueue clashes={clashes} sending={sending} onSend={send} focus={focus} onFocus={setFocus} />
            </section>
            <ZoneList zones={Object.values(state.zones)} />
            <Activity log={state.log} spots={Object.values(state.spots)} />
            <p className="px-4 pb-5 pt-1 text-[11.5px] leading-relaxed text-fg-subtle">
              Parked counts are what the vans&apos; GPS shows right now. Arrivals and waits are predictions from dispatch plans and the dwell times seen today. CurbPulse never says a bay is free, only how full it should be.
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}

function LinkDot({ link }: { link: 'connecting' | 'live' | 'down' }) {
  const c = link === 'live' ? 'bg-ok' : link === 'down' ? 'bg-clash' : 'bg-busy';
  return <span aria-hidden className={`block size-2 rounded-full ${c}`} />;
}

function Legend() {
  const item = (c: string, t: string) => (
    <span className="flex items-center gap-1.5"><span className="block size-2.5 rounded-full" style={{ background: c }} />{t}</span>
  );
  return (
    <div className="pointer-events-none absolute left-3 top-3 flex flex-wrap gap-x-3 gap-y-1 rounded-md border border-line bg-asphalt/85 px-2.5 py-1.5 text-[11px] text-fg-muted backdrop-blur-sm">
      {item('#49b882', 'room')}
      {item('#e0a43a', 'full')}
      {item('#e5534b', 'over capacity soon')}
      {item('#7fb8e6', 'curb we found')}
    </div>
  );
}
