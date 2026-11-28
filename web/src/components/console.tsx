'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MotionConfig } from 'motion/react';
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
import { HowToRead } from './how-to-read';

type Source = { source: string; label: string; live: boolean };

export function Console() {
  const { state, link } = useCurbStream();
  const [source, setSource] = useState<Source | null>(null);
  const [focus, setFocus] = useState<string | null>(null);
  const [auto, setAuto] = useState(false);
  const [sent, setSent] = useState<Record<string, boolean>>({});
  const [now, setNow] = useState(() => Date.now());
  const autoSent = useRef(new Set<string>());

  useEffect(() => { fetch('/api/source').then((r) => r.json()).then(setSource).catch(() => {}); }, [link]);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);

  const send = useCallback(async (c: Clash) => {
    if (!c.to) return;
    setSent((s) => ({ ...s, [c.vehicleId]: true }));
    try {
      await fetch('/api/command', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ type: 'reroute', vehicleId: c.vehicleId, toStopId: c.to.stopId }) });
    } finally {
      setTimeout(() => setSent((s) => { const { [c.vehicleId]: _, ...rest } = s; return rest; }), 5000);
    }
  }, []);

  const clashes = useMemo(() => Object.values(state.clashes).sort((a, b) => a.etaS - b.etaS), [state.clashes]);

  // auto mode: send every suggestion that has somewhere to go, once
  useEffect(() => {
    if (!auto) return;
    for (const c of clashes) {
      const key = `${c.vehicleId}:${c.zoneId}:${c.to?.stopId}`;
      if (c.to && c.action !== 'hold' && !autoSent.current.has(key)) { autoSent.current.add(key); send(c); }
    }
  }, [auto, clashes, send]);

  return (
    <MotionConfig reducedMotion="user">
      <div className="flex h-dvh overflow-hidden bg-night max-lg:h-auto max-lg:min-h-dvh max-lg:flex-col max-lg:overflow-visible">
        <main className="relative min-h-0 flex-1 max-lg:h-[62dvh] max-lg:flex-none">
          <StreetMap state={state} focus={focus} onPick={setFocus} />

          {/* top left: who we are and where */}
          <header className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-4 p-5 max-sm:p-4">
            <div className="pointer-events-auto flex items-center gap-3">
              <span className="grid size-11 place-items-center rounded-xl bg-night-2/90 text-cream ring-1 ring-rule-strong backdrop-blur">
                <Logo live={link === 'live'} />
              </span>
              <div>
                <h1 className="serif text-[26px] leading-none">Curb<em>Pulse</em></h1>
                <Place now={now} />
              </div>
            </div>
            <div className="pointer-events-auto max-sm:hidden"><HowToRead /></div>
          </header>

          {/* bottom left: the three numbers, written over the street */}
          <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t max-lg:hidden from-night via-night/70 to-transparent px-5 pb-5 pt-24 max-sm:px-4">
            <Numbers stats={state.stats} />
          </div>
        </main>

        <aside className="flex w-[420px] shrink-0 flex-col border-l border-rule bg-night-2 max-lg:w-full max-lg:border-l-0 max-lg:border-t">
          <div className="kerb-stripe h-[5px] shrink-0 opacity-90" aria-hidden />
          <div className="flex items-center justify-between gap-3 px-5 pt-4">
            <Status link={link} source={source} last={ago(state.lastEventAt, now)} />
            <AutoSwitch checked={auto} onChange={setAuto} />
          </div>

          <div className="scroll-thin min-h-0 flex-1 overflow-y-auto max-lg:overflow-visible">
            <div className="border-b border-rule px-5 pb-5 pt-4 lg:hidden"><Numbers stats={state.stats} compact /></div>
            <section aria-labelledby="clash-h" className="px-5 pb-6 pt-5">
              <div className="mb-1 flex items-baseline gap-2">
                <h2 id="clash-h" className="serif text-[30px] leading-none">Heads up</h2>
                {clashes.length > 0 && <span className="num rounded-full bg-clash px-2 py-0.5 text-[12px] font-semibold text-night">{clashes.length}</span>}
              </div>
              <p className="mb-4 text-[13px] text-cream-3">Vans about to find their curb full. Fix it before they get there.</p>
              <ClashQueue clashes={clashes} sent={sent} onSend={send} focus={focus} onFocus={setFocus} now={now} />
            </section>
            <ZoneList zones={Object.values(state.zones)} spots={Object.values(state.spots)} />
            <Activity log={state.log} />
            <p className="px-5 pb-7 pt-2 text-[11.5px] leading-relaxed text-cream-3">
              Parked counts come from the vans&apos; own GPS. Arrivals and waits are predictions. CurbPulse never says a bay is free.
            </p>
          </div>
        </aside>
      </div>
    </MotionConfig>
  );
}

// "Bengaluru Central · evening, 8:47 pm", always in IST because that's where the street is
function Place({ now }: { now: number }) {
  const d = new Date(now);
  const hour = Number(d.toLocaleString('en-IN', { hour: 'numeric', hour12: false, timeZone: 'Asia/Kolkata' }));
  const part = hour < 5 ? 'late night' : hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : hour < 21 ? 'evening' : 'night';
  const time = d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' }).toLowerCase();
  return (
    <p className="mt-1 text-[12.5px] text-cream-2" suppressHydrationWarning>
      Bengaluru Central <span className="text-cream-3">·</span> {part}, <span className="num">{time}</span>
    </p>
  );
}

function Status({ link, source, last }: { link: Link; source: Source | null; last: string }) {
  const tone = link === 'live' ? 'var(--ok)' : link === 'down' ? 'var(--clash)' : 'var(--busy)';
  const text = link === 'live' ? (source?.label ?? 'Live') : link === 'down' ? 'Reconnecting' : 'Connecting';
  return (
    <div className="flex min-w-0 items-center gap-2 text-[12px]">
      <span aria-hidden className="relative flex size-2">
        {link === 'live' && <span className="absolute inset-0 rounded-full motion-safe:animate-[ping_1.8s_ease-out_infinite]" style={{ background: tone }} />}
        <span className="relative size-2 rounded-full" style={{ background: tone }} />
      </span>
      <span className="truncate text-cream-2">{text}</span>
      {link === 'live' && <span className="text-cream-3 max-sm:hidden">· {last}</span>}
      {source && !source.live && <span className="text-cream-3">· simulated</span>}
    </div>
  );
}
