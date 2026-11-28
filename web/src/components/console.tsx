'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useCurbStream, type Link } from '@/lib/use-curb-stream';
import { ago } from '@/lib/format';
import type { Clash } from '@/lib/types';
import { StreetMap } from './street-map';
import { Numbers } from './numbers';
import { ClashQueue } from './clash-queue';
import { ZoneList } from './zone-list';
import { Activity } from './activity';
import { AutoSwitch } from './auto-switch';
import { Logo } from './logo';
import { MotionConfig } from 'motion/react';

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

  return (
    <MotionConfig reducedMotion="user">
    <div className="flex h-dvh flex-col overflow-hidden max-lg:h-auto max-lg:min-h-dvh max-lg:overflow-visible">
      <header className="flex h-14 shrink-0 items-center gap-3 border-b border-line bg-card px-5">
        <Logo live={link === 'live'} />
        <h1 className="text-[16px] font-semibold tracking-tight">CurbPulse</h1>
        <span className="text-[13px] text-ink-3 max-sm:hidden">Bengaluru Central</span>
        <Status link={link} source={source} last={ago(state.lastEventAt, now)} />
      </header>

      <div className="flex min-h-0 flex-1 max-lg:flex-col">
        <main className="relative min-h-0 flex-1 max-lg:h-[56dvh] max-lg:flex-none">
          <StreetMap state={state} focus={focus} onPick={setFocus} />
        </main>

        <aside className="flex w-[380px] shrink-0 flex-col border-l border-line bg-card max-lg:w-full max-lg:border-l-0 max-lg:border-t">
          <Numbers stats={state.stats} />
          <div className="min-h-0 flex-1 overflow-y-auto max-lg:overflow-visible">
            <section aria-labelledby="clash-h" className="px-5 pb-5 pt-4">
              <div className="mb-3 flex items-center justify-between">
                <h2 id="clash-h" className="label">Heads up {clashes.length > 0 && <span className="text-ink">· {clashes.length}</span>}</h2>
                <AutoSwitch checked={auto} onChange={setAuto} />
              </div>
              <ClashQueue clashes={clashes} sending={sending} onSend={send} focus={focus} onFocus={setFocus} />
            </section>
            <ZoneList zones={Object.values(state.zones)} spots={Object.values(state.spots)} />
            <Activity log={state.log} />
            <p className="px-5 pb-6 text-[11.5px] leading-relaxed text-ink-3">
              Parked counts come from the vans&apos; GPS. Arrivals and waits are predictions. CurbPulse never says a bay is free.
            </p>
          </div>
        </aside>
      </div>
    </div>
    </MotionConfig>
  );
}

function Status({ link, source, last }: { link: Link; source: Source | null; last: string }) {
  const dot = link === 'live' ? 'bg-ok' : link === 'down' ? 'bg-clash' : 'bg-busy';
  const text = link === 'live' ? `${source?.label ?? 'Live'}` : link === 'down' ? 'Reconnecting' : 'Connecting';
  return (
    <div className="ml-auto flex items-center gap-2 rounded-full border border-line px-3 py-1 text-[12px]">
      <span aria-hidden className={`block size-1.5 rounded-full ${dot}`} />
      <span>{text}</span>
      {link === 'live' && <span className="text-ink-3 max-sm:hidden">· {last}</span>}
      {source && !source.live && <span className="text-ink-3">· simulated</span>}
    </div>
  );
}
