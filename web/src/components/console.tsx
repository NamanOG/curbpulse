'use client';
// the whole screen: header, the street on the left, the dispatcher's column on the right.
// on a phone it's the same column under a shorter map, nothing hidden.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useCurbStream, type Link } from '@/lib/use-curb-stream';
import { ago, hhmm } from '@/lib/format';
import type { Clash, LogLine } from '@/lib/types';
import type { Selection } from '@/lib/derive';
import { StreetMap } from './street-map';
import { Conflicts, sentKey, type Sent } from './conflicts';
import { Zones } from './zones';
import { Curbs } from './curbs';
import { Vehicles } from './vehicles';
import { Activity } from './activity';
import { Totals } from './totals';
import { Details } from './details';
import { MapKey } from './map-key';
import { Logo } from './logo';

type Source = { source: string; label: string; live: boolean; up?: boolean };

export function Console() {
  const { state, link } = useCurbStream();
  const [source, setSource] = useState<Source | null>(null);
  const [selected, setSelected] = useState<Selection>(null);
  const [auto, setAuto] = useState(false);
  const [sent, setSent] = useState<Record<string, Sent>>({});
  const [sentLog, setSentLog] = useState<LogLine[]>([]);
  const [now, setNow] = useState(() => Date.now());
  const [mounted, setMounted] = useState(false); // the page is prerendered, so the clock waits for the browser
  const autoSent = useRef(new Set<string>());

  useEffect(() => { fetch('/api/source').then((r) => r.json()).then(setSource).catch(() => {}); }, [link]);
  useEffect(() => { setMounted(true); setNow(Date.now()); const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setSelected(null); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, []);

  const send = useCallback(async (c: Clash) => {
    if (!c.to) return;
    const key = sentKey(c), to = c.to.name;
    setSent((s) => ({ ...s, [key]: { at: Date.now(), status: 'sending', to } }));
    const ok = await fetch('/api/command', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ type: 'reroute', vehicleId: c.vehicleId, toStopId: c.to.stopId }),
    }).then((r) => r.ok).catch(() => false);
    const at = Date.now();
    setSent((s) => ({ ...s, [key]: { at, status: ok ? 'sent' : 'failed', to } }));
    if (ok) {
      const what = c.action === 'swap' ? `do ${to} first, then ${c.zoneName}` : `park at ${to} instead of ${c.zoneName}`;
      setSentLog((l) => [{ id: `sent-${key}-${at}`, ts: new Date(at).toISOString(), kind: 'sent' as const, at, text: `Sent to ${c.vehicleId}: ${what}` }, ...l].slice(0, 40));
    }
  }, []);

  const clashes = useMemo(() => Object.values(state.clashes).sort((a, b) => a.etaS - b.etaS), [state.clashes]);

  // auto-send: every suggestion with somewhere to go, once. holds are never sent.
  useEffect(() => {
    if (!auto) return;
    for (const c of clashes) {
      const key = sentKey(c);
      if (c.to && c.action !== 'hold' && !autoSent.current.has(key) && !sent[key]) { autoSent.current.add(key); send(c); }
    }
  }, [auto, clashes, send, sent]);

  // a picked thing that disappeared (conflict cleared, curb gone) shouldn't leave an empty panel
  useEffect(() => {
    if (!selected) return;
    const gone = selected.kind === 'van' ? !state.vans[selected.id] : selected.kind === 'zone' ? !state.zones[selected.id] : !state.spots[selected.id];
    if (gone && Object.keys(state.vans).length) setSelected(null);
  }, [selected, state.vans, state.zones, state.spots]);

  const log = useMemo(() => [...state.log, ...sentLog].sort((a, b) => (b.at ?? 0) - (a.at ?? 0)), [state.log, sentLog]);
  const pick = useCallback((s: Selection) => setSelected((cur) => (cur && s && cur.kind === s.kind && cur.id === s.id ? null : s)), []);

  return (
    <div className="flex h-dvh flex-col bg-ground max-lg:h-auto max-lg:min-h-dvh">
      <Header link={link} source={source} last={state.lastEventAt} now={mounted ? now : null} zones={Object.keys(state.zones).length} />
      {link === 'down' && (
        <p role="alert" className="border-b border-conflict bg-conflict-soft px-5 py-2 text-sm">
          Lost the connection to the pipeline. Trying again every few seconds. What you see is from {state.lastEventAt ? hhmm(state.lastEventAt, true) : 'before the page loaded'} and may be out of date.
        </p>
      )}
      <div className="flex min-h-0 flex-1 max-lg:flex-col">
        <main className="relative min-h-0 flex-1 max-lg:h-[55dvh] max-lg:flex-none">
          <StreetMap state={state} selected={selected} onSelect={pick} />
          <Details st={state} selected={selected} onClose={() => setSelected(null)} onSelect={setSelected} />
          <MapKey />
        </main>
        <aside aria-label="Operations" className="scroll-thin w-[440px] shrink-0 overflow-y-auto border-l border-line bg-panel max-lg:w-full max-lg:overflow-visible max-lg:border-l-0 max-lg:border-t">
          {link === 'connecting' && !state.lastEventAt ? (
            <p className="px-5 py-6 text-sm text-ink-3" role="status">Connecting to the pipeline…</p>
          ) : (
            <>
              <Conflicts st={state} clashes={clashes} now={now} sent={sent} onSend={send} auto={auto} onAuto={setAuto} selected={selected} onSelect={pick} />
              <Zones st={state} selected={selected} onSelect={pick} />
              <Curbs st={state} selected={selected} onSelect={pick} />
              <Vehicles st={state} selected={selected} onSelect={pick} />
              <Activity log={log} />
              <Totals stats={state.stats} />
            </>
          )}
          <p className="border-t border-line px-5 py-5 text-xs text-ink-3">
            Simulated fleet: 8 vans from our own GPS generator, streamed and processed through Condense. Parked counts come from the vans&apos; GPS. Arrivals, waits and conflicts are predictions. CurbPulse never says a bay is free.
          </p>
        </aside>
      </div>
    </div>
  );
}

function Header({ link, source, last, now, zones }: { link: Link; source: Source | null; last: number | null; now: number | null; zones: number }) {
  const dot = link === 'live' ? 'bg-ink' : link === 'down' ? 'bg-conflict' : 'border border-ink-3';
  const status = link === 'live' ? `updated ${ago(last, now ?? Date.now())}` : link === 'down' ? 'reconnecting' : 'connecting';
  return (
    <header className="flex shrink-0 flex-wrap items-center gap-x-6 gap-y-1 border-b border-line bg-panel px-5 py-3 max-sm:px-4">
      <div className="flex items-center gap-2.5">
        <Logo size={26} />
        <h1 className="text-xl font-bold">CurbPulse</h1>
      </div>
      <p className="text-sm text-ink-2">Bengaluru CBD{zones > 0 && <> · <span className="data">{zones}</span> loading zones</>}</p>
      <p className="flex items-center gap-2 text-sm" role="status" aria-live="off">
        <span aria-hidden className={`size-2 rounded-full ${dot}`} />
        <span className="font-semibold">Simulated fleet</span>
        <span className="text-ink-3">{source && source.up !== false ? `via ${source.label === 'Local simulation' ? 'local simulation' : 'Condense'}, ` : ''}{status}</span>
      </p>
      <p className="data ml-auto text-sm text-ink-2 max-sm:hidden">{now != null && `${hhmm(now)} IST`}</p>
    </header>
  );
}
