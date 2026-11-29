'use client';
// the whole screen, laid out like any app people already know:
//   left  a labelled sidebar: what CurbPulse is, where the data comes from, the views, help and settings
//   middle the street map, with its key at the top left
//   right the view you picked. it opens on "Needs attention", the only one that asks you to do something
// on a phone: a short header, the map as a band, the view under it, and the same views as a bottom tab bar.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useCurbStream, type Link } from '@/lib/use-curb-stream';
import { useAppearance, useFlag, type Appearance } from '@/lib/theme';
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
import { AppearanceToggle, Settings } from './settings';
import { HowItWorks } from './how-it-works';
import { Wordmark } from './logo';
import { Pipeline } from './pipeline';
import { CircleAlert, CircleHelp, History, Workflow, Map as MapIcon, MapPinPlusInside, Settings as SettingsIcon, SquareParking, Van, WifiOff } from 'lucide-react';

type Source = { source: string; label: string; live: boolean; up?: boolean };
type View = 'attention' | 'map' | 'zones' | 'vans' | 'curbs' | 'activity' | 'pipeline';
const NAV: { id: View; label: string; short: string; Icon: typeof Van }[] = [
  { id: 'attention', label: 'Needs attention', short: 'Attention', Icon: CircleAlert },
  { id: 'zones', label: 'Loading zones', short: 'Zones', Icon: SquareParking },
  { id: 'vans', label: 'Vans', short: 'Vans', Icon: Van },
  { id: 'curbs', label: 'Discovered curbs', short: 'Curbs', Icon: MapPinPlusInside },
  { id: 'activity', label: 'Activity', short: 'Activity', Icon: History },
  { id: 'pipeline', label: 'Live pipeline', short: 'Pipeline', Icon: Workflow },
];
// a phone has no room for a map beside the list, so the map is its own tab, curbs live under zones and the pipeline under activity
const PHONE: { id: View; short: string; Icon: typeof Van }[] = [
  { id: 'attention', short: 'Attention', Icon: CircleAlert },
  { id: 'map', short: 'Map', Icon: MapIcon },
  { id: 'zones', short: 'Zones', Icon: SquareParking },
  { id: 'vans', short: 'Vans', Icon: Van },
  { id: 'activity', short: 'Activity', Icon: History },
];

export function Console() {
  const { state, link } = useCurbStream();
  const [source, setSource] = useState<Source | null>(null);
  const [selected, setSelected] = useState<Selection>(null);
  const [auto, setAuto] = useState(false);
  const [view, setView] = useState<View>('attention');
  const [settings, setSettings] = useState(false);
  const [guide, setGuide] = useFlag('curbpulse-guide', true);
  const { choice, choose, dark } = useAppearance();
  const [focus, setFocus] = useState<string | null>(null); // the decision open in the queue
  const [sent, setSent] = useState<Record<string, Sent>>({});
  const [sentLog, setSentLog] = useState<LogLine[]>([]);
  const [now, setNow] = useState(() => Date.now());
  const [mounted, setMounted] = useState(false); // the page is prerendered, so the clock waits for the browser
  const autoSent = useRef(new Set<string>());

  useEffect(() => { fetch('/api/source').then((r) => r.json()).then(setSource).catch(() => {}); }, [link]);
  useEffect(() => { setMounted(true); setNow(Date.now()); const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.querySelector('dialog[open]')) setSelected(null); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, []);

  // the route answers 200 only when the transform took the command and handed it to kafka.
  // anything else is unconfirmed: it may or may not have gone out, so we don't say "nothing changed".
  const send = useCallback(async (c: Clash, auto = false) => {
    if (!c.to) return;
    const key = sentKey(c), to = c.to.name, base = { to, toStopId: c.to.stopId, zoneId: c.zoneId, auto };
    setSent((s) => ({ ...s, [key]: { ...base, at: Date.now(), status: 'sending' } }));
    const ok = await fetch('/api/command', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ type: 'reroute', vehicleId: c.vehicleId, toStopId: c.to.stopId }),
    }).then((r) => r.ok).catch(() => false);
    const at = Date.now();
    setSent((s) => ({ ...s, [key]: { ...base, at, status: ok ? 'sent' : 'unconfirmed' } }));
    const what = c.action === 'swap' ? `do ${to} first, then ${c.zoneName}` : `park at ${to} instead of ${c.zoneName}`;
    setSentLog((l) => [{ id: `sent-${key}-${at}`, ts: new Date(at).toISOString(), kind: 'sent' as const, at,
      text: ok ? `${auto ? 'Auto-sent' : 'Sent'} to ${c.vehicleId}: ${what}` : `Not confirmed: ${c.vehicleId}, ${what}` }, ...l].slice(0, 40));
  }, []);

  const clashes = useMemo(() => Object.values(state.clashes).sort((a, b) => a.etaS - b.etaS), [state.clashes]);

  // auto-send: every suggestion with somewhere to go, once. holds are never sent.
  useEffect(() => {
    if (!auto) return;
    for (const c of clashes) {
      const key = sentKey(c);
      if (c.to && c.action !== 'hold' && !autoSent.current.has(key) && !sent[key]) { autoSent.current.add(key); send(c, true); }
    }
  }, [auto, clashes, send, sent]);

  // a picked thing that disappeared (conflict cleared, curb gone) shouldn't leave an empty panel
  useEffect(() => {
    if (!selected) return;
    const gone = selected.kind === 'van' ? !state.vans[selected.id] : selected.kind === 'zone' ? !state.zones[selected.id] : !state.spots[selected.id];
    if (gone && Object.keys(state.vans).length) setSelected(null);
  }, [selected, state.vans, state.zones, state.spots]);

  // focus '' = the dispatcher closed the open card, so don't open the first one again
  const openId = focus === '' ? null : clashes.find((c) => c.vehicleId === focus)?.vehicleId ?? clashes[0]?.vehicleId ?? null;
  const sentVans = useMemo(() => new Set(Object.entries(sent).filter(([, v]) => v.status === 'sent').map(([k]) => k.split(':')[0])), [sent]);
  const log = useMemo(() => [...state.log, ...sentLog].sort((a, b) => (b.at ?? 0) - (a.at ?? 0)), [state.log, sentLog]);
  const pick = useCallback((s: Selection) => setSelected((cur) => (cur && s && cur.kind === s.kind && cur.id === s.id ? null : s)), []);

  const wide = useWide();
  const mapBox = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  // on a phone, picking something in a list scrolls up to the map so you see where it is
  const show = useCallback((s: Selection) => {
    setSelected(s);
    if (wide === false) { setView('map'); window.scrollTo({ top: 0 }); }
  }, [wide]);
  const go = useCallback((v: View) => {
    setView(v);
    if (wide === false) window.scrollTo({ top: 0, behavior: still() ? 'auto' : 'smooth' });
  }, [wide]);
  const help = useCallback(() => setGuide(true), [setGuide]);
  // the map is its own tab only on a phone. turning a tablet or widening the window shouldn't leave the panel empty
  useEffect(() => { if (wide && view === 'map') setView('attention'); }, [wide, view]);

  const counts: Partial<Record<View, number>> = { attention: clashes.length, zones: Object.keys(state.zones).length, vans: Object.keys(state.vans).length, curbs: Object.keys(state.spots).length };
  const status = link === 'live' ? `Updated ${ago(state.lastEventAt, mounted ? now : Date.now())}` : link === 'down' ? 'Connection lost, reconnecting' : 'Connecting';
  const via = source && source.up !== false ? (source.label === 'Local simulation' ? 'local simulation' : 'Condense') : 'Condense';

  const mapView = (
    <div ref={mapBox} className="relative h-full min-h-0 scroll-mt-14">
      <StreetMap state={state} selected={selected} onSelect={pick} focus={openId} sent={sentVans} dark={dark} />
      <Details st={state} selected={selected} onClose={() => setSelected(null)} onSelect={setSelected} />
      {wide != null && <MapKey wide={wide} />}
    </div>
  );

  const current = (
    <div role="region" aria-label={NAV.find((n) => n.id === view)?.label ?? 'Map'}>
      {view === 'attention' && (!state.lastEventAt
        ? <p className="px-5 py-6 text-sm text-ink-2 max-sm:px-4" role="status">{link === 'down'
            ? 'No data yet. CurbPulse can\u2019t reach the pipeline, so it can\u2019t tell which vans may wait. It keeps trying.'
            : 'Connecting to the pipeline…'}</p>
        : <Conflicts st={state} clashes={clashes} now={now} sent={sent} onSend={send} auto={auto} onAuto={setAuto}
            focus={focus} onFocus={setFocus} onShow={show} />)}
      {view === 'zones' && <Zones st={state} selected={selected} onSelect={show} />}
      {view === 'zones' && wide === false && <Curbs st={state} selected={selected} onSelect={show} />}
      {view === 'vans' && <Vehicles st={state} selected={selected} onSelect={show} />}
      {view === 'curbs' && <Curbs st={state} selected={selected} onSelect={show} />}
      {view === 'activity' && <><Activity log={log} /><Totals stats={state.stats} /></>}
      {view === 'activity' && wide === false && <Pipeline lastEventAt={state.lastEventAt} now={now} />}
      {view === 'pipeline' && <Pipeline lastEventAt={state.lastEventAt} now={now} />}
    </div>
  );

  const banner = link === 'down' && (
    <p role="alert" className="flex items-start gap-2.5 bg-ink px-5 py-2.5 text-sm text-panel max-sm:px-4">
      <WifiOff size={16} strokeWidth={1.75} aria-hidden className="mt-0.5 shrink-0" />
      <span><b className="font-semibold">Lost the connection to the pipeline.</b> Trying again every few seconds. Everything shown is from {state.lastEventAt ? hhmm(state.lastEventAt, true) : 'before the page loaded'} and may be out of date. Don&apos;t send from stale numbers.</span>
    </p>
  );

  const dialogs = <><HowItWorks open={guide && mounted} onClose={() => setGuide(false)} via={via} /><Settings open={settings} onClose={() => setSettings(false)} appearance={choice} onAppearance={choose} auto={auto} onAuto={setAuto} onGuide={help} via={via} /></>;
  const zoneCount = Object.keys(state.zones).length;

  if (wide !== false) {
    return (
      <div className="flex h-dvh bg-ground">
        <Sidebar view={view} onView={go} counts={counts} link={link} status={status} via={via} vans={counts.vans ?? 0} onHelp={help} onSettings={() => setSettings(true)} />
        <div className="flex min-w-0 flex-1 flex-col">
          {banner}
          <ContextBar zones={zoneCount} now={mounted ? now : null} appearance={choice} onAppearance={choose} />
          <div className="flex min-h-0 flex-1">
            <main className="relative min-h-0 flex-1" aria-label="Street map">{wide && mapView}</main>
            <aside aria-label="Selected view" className="scroll-thin w-[400px] shrink-0 overflow-y-auto border-l border-line bg-ground xl:w-[420px]">
              {current}
            </aside>
          </div>
        </div>
        {dialogs}
      </div>
    );
  }

  // phone: a slim header, one status line with the appearance switch, then one view at a time.
  // the attention list starts right under the status line so the top decision is fully on the first screen.
  return (
    <div className="min-h-dvh bg-ground pb-[calc(64px+env(safe-area-inset-bottom))]">
      <header className="sticky top-0 z-20 border-b border-line bg-panel">
        <div className="flex items-center gap-1 px-4 pt-1.5">
          <h1 className="m-0 mr-auto"><Wordmark size={22} /></h1>
          <button type="button" onClick={help} aria-label="How CurbPulse works" className="grid size-10 place-items-center rounded-lg text-ink-2 hover:bg-sunk"><CircleHelp size={20} strokeWidth={1.75} aria-hidden /></button>
          <button type="button" onClick={() => setSettings(true)} aria-label="Settings" className="grid size-10 place-items-center rounded-lg text-ink-2 hover:bg-sunk"><SettingsIcon size={20} strokeWidth={1.75} aria-hidden /></button>
        </div>
        <div className="flex items-center gap-3 px-4 pb-2 pt-1">
          <p className="min-w-0 flex-1 text-xs leading-4" role="status" aria-live="off">
            <span className="flex items-center gap-1.5 font-semibold"><span aria-hidden className={`size-1.5 shrink-0 rounded-full ${link === 'live' ? 'bg-kerb' : 'border border-ink-3'}`} />Simulated fleet</span>
            <span className="block truncate text-ink-3">{link === 'live' ? <>Watching {zoneCount || ''} zones · next 10 min</> : status}</span>
          </p>
          <AppearanceToggle value={choice} onChange={choose} compact />
        </div>
      </header>
      {banner}
      <section aria-label="Street map" className={view === 'map' ? 'h-[calc(100dvh-64px-env(safe-area-inset-bottom)-91px)] min-h-[360px]' : 'hidden'}>{mapView}</section>
      {view !== 'map' && <div ref={panel}>{current}</div>}
      <nav aria-label="Views" className="fixed inset-x-0 bottom-0 z-20 flex border-t border-line bg-panel pb-[env(safe-area-inset-bottom)]">
        {PHONE.map(({ id, short, Icon }) => (
          <button key={id} type="button" onClick={() => go(id)} aria-current={view === id ? 'page' : undefined}
            className={`relative flex h-16 flex-1 flex-col items-center justify-center gap-1 text-[11px] ${view === id ? 'font-semibold text-ink' : 'text-ink-3'}`}>
            <Icon size={20} strokeWidth={view === id ? 2 : 1.75} aria-hidden />
            {short}
            {id === 'attention' && clashes.length > 0 && (
              <span className="data absolute left-[calc(50%+6px)] top-2 grid h-4 min-w-4 place-items-center rounded-full bg-conflict px-1 text-[10px] font-bold text-ground" aria-label={`${clashes.length} vans may wait`}>{clashes.length}</span>
            )}
          </button>
        ))}
      </nav>
      {dialogs}
    </div>
  );
}

function Sidebar({ view, onView, counts, link, status, via, vans, onHelp, onSettings }: {
  view: View; onView: (v: View) => void; counts: Partial<Record<View, number>>; link: Link; status: string; via: string; vans: number;
  onHelp: () => void; onSettings: () => void;
}) {
  const item = 'flex h-10 w-full items-center gap-3 rounded-lg px-3 text-left text-sm';
  return (
    <nav aria-label="CurbPulse" className="scroll-thin flex w-[240px] shrink-0 flex-col overflow-y-auto border-r border-line bg-panel">
      <div className="px-5 pb-4 pt-4">
        <h1 className="m-0"><Wordmark size={24} /></h1>
        <p className="mt-2 text-sm text-ink-2">Warns you before a delivery van reaches a loading zone with no bay left.</p>
      </div>

      <div className="mx-3 rounded-xl bg-sunk px-3 py-2.5 text-sm" role="status" aria-live="off">
        <p className="flex items-center gap-2 font-semibold">
          {link === 'down' ? <WifiOff size={14} strokeWidth={1.75} aria-hidden /> : <span aria-hidden className={`size-2 shrink-0 rounded-full ${link === 'live' ? 'bg-kerb' : 'border border-ink-3'}`} />}
          Simulated fleet
        </p>
        <p className="mt-1 text-xs text-ink-2"><span className="data">{vans || 8}</span> test vans from our own GPS generator, streamed through {via}. Not real drivers.</p>
        <p className="mt-1 text-xs text-ink-3">{status}</p>
      </div>

      <ul className="mt-4 flex flex-col gap-0.5 px-3">
        {NAV.map(({ id, label, Icon }) => {
          const n = counts[id];
          const on = view === id;
          return (
            <li key={id}>
              <button type="button" onClick={() => onView(id)} aria-current={on ? 'page' : undefined}
                className={`${item} ${on ? 'bg-sunk font-semibold text-ink' : 'text-ink-2 hover:bg-sunk/70 hover:text-ink'}`}>
                <Icon size={18} strokeWidth={1.75} aria-hidden className={id === 'curbs' ? 'text-found' : ''} />
                <span className="flex-1">{label}</span>
                {n != null && (id === 'attention'
                  ? (n > 0 ? <span className="data rounded-full bg-conflict-soft px-2 text-xs font-semibold text-conflict">{n}</span> : <span className="data text-xs text-ink-3">0</span>)
                  : <span className="data text-xs text-ink-3">{n}</span>)}
              </button>
            </li>
          );
        })}
      </ul>

      <ul className="mt-auto flex flex-col gap-0.5 border-t border-line px-3 py-3">
        <li><button type="button" onClick={onHelp} className={`${item} text-ink-2 hover:bg-sunk hover:text-ink`}><CircleHelp size={18} strokeWidth={1.75} aria-hidden />How CurbPulse works</button></li>
        <li><button type="button" onClick={onSettings} className={`${item} text-ink-2 hover:bg-sunk hover:text-ink`}><SettingsIcon size={18} strokeWidth={1.75} aria-hidden />Settings</button></li>
      </ul>
    </nav>
  );
}

// one line over the map that answers "what am I looking at"
function ContextBar({ zones, now, appearance, onAppearance }: { zones: number; now: number | null; appearance: Appearance; onAppearance: (a: Appearance) => void }) {
  return (
    <div className="flex h-14 shrink-0 items-center gap-4 border-b border-line bg-panel px-5 text-sm">
      <p className="min-w-0 truncate"><b className="font-semibold">Bengaluru CBD</b> <span className="text-ink-2">· watching {zones ? <span className="data">{zones}</span> : 'the'} loading zones · predictions look 10 minutes ahead</span></p>
      <p className="data ml-auto shrink-0 text-ink-3">{now != null && `${hhmm(now)} IST`}</p>
      <AppearanceToggle value={appearance} onChange={onAppearance} />
    </div>
  );
}

function useWide() {
  const [wide, setWide] = useState<boolean | null>(null); // unknown until the browser says, so the map mounts once
  useEffect(() => {
    const q = window.matchMedia('(min-width: 1024px)');
    const on = () => setWide(q.matches);
    on();
    q.addEventListener('change', on);
    return () => q.removeEventListener('change', on);
  }, []);
  return wide;
}
