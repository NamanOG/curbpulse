'use client';
// "Live pipeline": what runs in Condense, drawn as the workflow it is. nodes are the deployed connectors and
// the transform, edges are the kafka topics between them with their live rate, and a return lane carries
// reroutes back to the vans. every number is read live from the transform's own counters (via /api/pipeline,
// numbers only). the screenshot is labelled with when it was taken.
import { useEffect, useRef, useState } from 'react';
import { Cpu, LayoutDashboard, RadioTower, Waves } from 'lucide-react';
import { hhmm } from '@/lib/format';
import { Section } from './section';

type Counts = Partial<Record<'in' | 'used' | 'outOfArea' | 'bad' | 'plans' | 'out' | 'held' | 'commands' | 'vans', number | null>>;
type Health = { at: string; up: boolean | null; local?: boolean; writing?: boolean | null; startedAt?: string | null; counts?: Counts; note?: string };
type Live = 'on' | 'off' | 'unknown';

const POLL_MS = 5000;
const SHOT = { full: '/pipeline/condense-canvas.jpg', src: '/pipeline/condense-canvas-nodes.jpg', taken: '29 Nov 2026, 8:03 PM IST', w: 550, h: 658 };

// how fast a counter is moving, from the first and the latest reading this page has seen (a minute at least,
// so slow counters like plans don't read as zero)
function perMin(first: Health | null, last: Health | null, k: keyof Counts) {
  const a = first?.counts?.[k], b = last?.counts?.[k];
  if (a == null || b == null || !first || !last) return null;
  const mins = (Date.parse(last.at) - Date.parse(first.at)) / 60000;
  return mins >= 1 ? Math.max(0, (b - a) / mins) : null;
}
const n = (v: number | null | undefined) => (v == null ? '–' : v.toLocaleString('en-IN'));
const rate = (v: number | null) => (v == null ? null : `${v < 10 ? v.toFixed(1) : Math.round(v)}/min`);
const since = (ms: number, now: number) => { const m = Math.max(0, Math.round((now - ms) / 60000)); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`; };

function Status({ live }: { live: Live }) {
  const dot = live === 'on' ? 'bg-free' : live === 'off' ? 'bg-conflict' : 'bg-line-strong';
  const word = live === 'on' ? 'Running' : live === 'off' ? 'Not responding' : 'No reading';
  return (
    <span className="flex shrink-0 items-center gap-1.5 rounded-full bg-sunk px-2 py-0.5 text-[11px] font-semibold text-ink-2">
      <span aria-hidden className="relative grid size-2 place-items-center">
        {live === 'on' && <span className="pulse-ring absolute inset-0 rounded-full bg-free" />}
        <span className={`relative size-2 rounded-full ${dot}`} />
      </span>
      {word}
    </span>
  );
}

// a node: the deployed thing, what kind it is, and its numbers as a small stat grid
function Node({ icon, name, kind, version, live, children }: { icon: React.ReactNode; name: string; kind: string; version?: string; live?: Live; children?: React.ReactNode }) {
  return (
    <li className="relative z-10 rounded-2xl border border-line bg-panel p-3 shadow-[0_1px_2px_rgba(var(--shadow-rgb),0.06)]">
      <div className="flex items-center gap-2.5">
        <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-xl bg-ink text-panel">{icon}</span>
        <div className="min-w-0 flex-1">
          <p className="data truncate text-[13px] font-semibold text-ink">{name}</p>
          <p className="text-xs leading-4 text-ink-3">{kind}{version && <> · <span className="data">{version}</span></>}</p>
        </div>
        {live && <Status live={live} />}
      </div>
      {children && <div className="mt-3">{children}</div>}
    </li>
  );
}

const Stats = ({ items }: { items: { k: string; v: React.ReactNode; sub?: React.ReactNode }[] }) => (
  <dl className="grid grid-cols-2 gap-1.5">
    {items.map((i) => (
      <div key={i.k} className="rounded-lg bg-sunk px-2.5 py-2">
        <dt className="text-[11px] text-ink-3">{i.k}</dt>
        <dd className="data text-[15px] font-semibold leading-5 text-ink">{i.v}</dd>
        {i.sub && <dd className="text-[11px] text-ink-3">{i.sub}</dd>}
      </div>
    ))}
  </dl>
);

// an edge: the kafka topic(s) between two nodes, on a rail the data visibly moves along
function Edge({ topics, label, back = false }: { topics: { name: string; rate?: string | null }[]; label: string; back?: boolean }) {
  return (
    <li className="relative flex min-h-[64px] items-center gap-3 py-2 pl-[46px]" aria-label={`${label}: ${topics.map((t) => t.name).join(', ')}`}>
      <span aria-hidden className={`absolute bottom-0 left-[29px] top-0 w-[2px] overflow-hidden rounded-full ${back ? 'rail-back' : 'bg-line-strong'}`}>
        <span className={back ? 'flow-dot flow-up' : 'flow-dot'} />
        <span className={back ? 'flow-dot flow-up flow-late' : 'flow-dot flow-late'} />
      </span>
      <div className="min-w-0">
        <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-3">{label}</p>
        <div className="mt-1 flex flex-wrap gap-1.5">
          {topics.map((t) => (
            <span key={t.name} className="data inline-flex items-center gap-1.5 rounded-md border border-line bg-panel px-1.5 py-0.5 text-[11.5px] text-ink">
              {t.name}{t.rate && <span className="text-ink-3">{t.rate}</span>}
            </span>
          ))}
        </div>
      </div>
    </li>
  );
}

export function Pipeline({ lastEventAt, now }: { lastEventAt: number | null; now: number }) {
  const [h, setH] = useState<Health | null>(null);
  const first = useRef<Health | null>(null);
  useEffect(() => {
    let dead = false;
    const read = () => fetch('/api/pipeline', { cache: 'no-store' }).then((r) => r.json()).then((x: Health) => {
      if (dead) return;
      if (!first.current && x.counts) first.current = x;
      setH(x);
    }).catch(() => { if (!dead) setH((p) => (p ? { ...p, up: false } : { at: new Date().toISOString(), up: false })); });
    read();
    const t = setInterval(read, POLL_MS);
    return () => { dead = true; clearInterval(t); };
  }, []);

  const c = h?.counts ?? {};
  const up: Live = h?.up == null ? 'unknown' : h.up ? 'on' : 'off';
  const fresh = lastEventAt != null && now - lastEventAt < 30_000;
  const vansLive: Live = !h || h.up == null ? 'unknown' : (c.vans ?? 0) > 0 && fresh ? 'on' : 'off';
  const r = (k: keyof Counts) => rate(perMin(first.current, h, k));
  const measuring = r('in') == null;

  return (
    <Section id="pipeline" title="Live pipeline"
      note={<>Running in Condense right now. The numbers come from the transform itself, refreshed every {POLL_MS / 1000} s. No Condense login needed.</>}>
      {h?.local && <p className="mb-3 rounded-lg bg-sunk px-3 py-2 text-sm text-ink-2">This copy runs the local simulation, not Condense, so the counters stay empty.</p>}

      <ol className="flex flex-col" aria-label="Pipeline, in the order data flows">
        <Node icon={<RadioTower size={18} strokeWidth={1.75} />} name="curbpulse-vans-v2" kind="Input connector" version="curbpulsegenerator 0.3.0" live={vansLive}>
          <p className="mb-2 text-sm text-ink-2">8 simulated vans on real Bengaluru streets, a GPS point every 2 s. The Condense Data Simulator (<span className="data">glyphcode-telematics-sim</span>) feeds the same topic.</p>
          <Stats items={[{ k: 'Vans sending', v: n(c.vans) }, { k: 'Route plans', v: n(c.plans), sub: r('plans') ?? undefined }]} />
        </Node>
        <Edge label="Kafka" topics={[{ name: 'glyphcode_telemetry_raw', rate: r('in') }, { name: 'glyphcode_dispatch_plan', rate: r('plans') }]} />
        <Node icon={<Cpu size={18} strokeWidth={1.75} />} name="curbpulse-transform-v3" kind="Transform" version="curbpulse 0.3.0" live={up}>
          <p className="mb-2 text-sm text-ink-2">Finds stops and dwell times, predicts which van finds a zone full, picks the fix.</p>
          <Stats items={[
            { k: 'GPS points read', v: n(c.in), sub: r('in') ?? undefined },
            { k: 'In our area', v: n(c.used), sub: c.in ? `${Math.round(((c.used ?? 0) / c.in) * 100)}% kept` : undefined },
            { k: 'Events written', v: n(c.out), sub: r('out') ?? undefined },
            { k: 'Up for', v: h?.startedAt ? since(Date.parse(h.startedAt), now) : '–', sub: h?.startedAt ? `since ${hhmm(h.startedAt)} IST` : undefined },
          ]} />
        </Node>
        <Edge label="Kafka, then HTTP via Condense ingress" topics={[{ name: 'glyphcode_curbpulse_events', rate: r('out') }]} />
        <Node icon={<LayoutDashboard size={18} strokeWidth={1.75} />} name="CurbPulse dashboard" kind="Next.js on Vercel, live stream to this page" live={lastEventAt == null ? 'unknown' : fresh ? 'on' : 'off'}>
          <Stats items={[{ k: 'Last event', v: lastEventAt ? hhmm(lastEventAt, true) : '–', sub: lastEventAt ? 'IST' : undefined }, { k: 'Reroutes sent', v: n(c.commands) }]} />
        </Node>
        <Edge back label="Back to the vans when you press Send" topics={[{ name: 'glyphcode_dispatch_commands' }]} />
        <Node icon={<Waves size={18} strokeWidth={1.75} />} name="curbpulse-vans-v2" kind="Same connector, follows the reroute" />
      </ol>
      {measuring && h?.up && <p className="mt-2 text-xs text-ink-3">Rates per minute appear after a minute on this page.</p>}

      <figure className="mt-5">
        <a href={SHOT.full} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-2xl border border-line bg-panel transition-colors hover:border-line-strong">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={SHOT.src} width={SHOT.w} height={SHOT.h} alt="The CurbPulse pipeline in the Condense console: the curbpulse-vans-v2 and glyphcode-telematics-sim input connectors feeding the curbpulse-transform-v3 transform, all running." className="h-auto w-full" />
        </a>
        <figcaption className="mt-1.5 text-xs text-ink-3">The same pipeline in the Condense console, screenshot taken {SHOT.taken}. Tap it for the whole page.</figcaption>
      </figure>
    </Section>
  );
}
