'use client';
// the job: a loading zone is about to have more vans than bays.
// one queue of decisions, soonest first, one row per van that may wait. nothing is said twice:
// the row says who, when and what we suggest. the open row adds the curb strip (why) and the action.
//   solid = seen (parked now). outlined = predicted. red = the predicted conflict, nothing else.
// two kinds of action, and they never look alike:
//   send: a button, happens inside curbpulse (the new plan goes to the driver's app)
//   call the driver: plain text marked "outside CurbPulse", because we don't place calls
import { Check, ChevronDown, LoaderCircle, MapPin, PhoneOutgoing, RotateCw, Send } from 'lucide-react';
import * as Switch from '@radix-ui/react-switch';
import type { State } from '@/lib/store';
import type { Clash, Outcome } from '@/lib/types';
import type { Selection } from '@/lib/derive';
import { duration, hhmm, roughMin } from '@/lib/format';
import { CurbStrip, soon, stripFor, type Strip } from './curb-strip';

export type Sent = { at: number; status: 'sending' | 'sent' | 'unconfirmed'; to: string; toStopId: string; zoneId: string; auto: boolean };
export const sentKey = (c: Clash) => `${c.vehicleId}:${c.zoneId}:${c.to?.stopId ?? ''}`;

// arrival in plain words. the countdown ticks, but a first look only needs "about how soon"
const arrives = (s: number) => { const t = soon(s); return t === 'now' ? 'Now' : t; };

export function Conflicts({ st, clashes, now, sent, onSend, auto, onAuto, focus, onFocus, onShow}: {
  st: State; clashes: Clash[]; now: number; sent: Record<string, Sent>; onSend: (c: Clash) => void;
  auto: boolean; onAuto: (v: boolean) => void; focus: string | null; onFocus: (id: string | null) => void; onShow: (s: Selection) => void;
}) {
  const recent = Object.entries(sent)
    .filter(([k, s]) => s.status === 'sent' && now - s.at < 120_000 && !clashes.some((c) => c.vehicleId === k.split(':')[0]))
    .map(([k, s]) => { const o = st.outcomes[k.split(':')[0]]; return { k, s, o: o && o.at >= s.at - 2000 ? o : undefined }; });
  const open = clashes.find((c) => c.vehicleId === focus)?.vehicleId ?? clashes[0]?.vehicleId ?? null;
  const zones = new Set(clashes.map((c) => c.zoneId)).size;

  return (
    <section aria-labelledby="queue-h" className="pb-4">
      <div className="px-5 pt-5 max-sm:px-4 max-sm:pt-4">
        <div className="flex items-baseline gap-2">
          <h2 id="queue-h" className="text-lg font-bold">{clashes.length ? 'Vans that may wait' : 'No van should have to wait'}</h2>
          {clashes.length > 0 && <span className="data rounded-full bg-conflict-soft px-2 text-sm font-semibold text-conflict">{clashes.length}</span>}
        </div>
        <p className="mt-1 text-sm text-ink-2">
          {clashes.length
            ? <>CurbPulse looks 10 minutes ahead. {clashes.length === 1 ? 'This van is' : 'These vans are'} heading to a loading zone that should be full when {clashes.length === 1 ? 'it arrives' : 'they arrive'}{zones > 1 ? ` (${zones} zones)` : ''}. Soonest first.</>
            : <>CurbPulse looks 10 minutes ahead. Every van heading to a loading zone is predicted to find a bay. If that changes, the van shows up here.</>}
        </p>
      </div>

      {clashes.length > 0 && (
        <ol className="mx-3 mt-2 flex flex-col gap-1" aria-label="Vans that may wait, soonest first">
          {clashes.map((c) => (
            <Decision key={c.vehicleId} st={st} c={c} now={now} open={c.vehicleId === open} sent={sent[sentKey(c)]} auto={auto}
              onOpen={() => onFocus(c.vehicleId === open ? null : c.vehicleId)} onSend={onSend} onShow={onShow} />
          ))}
        </ol>
      )}


      <AutoSend auto={auto} onAuto={onAuto} />

      {recent.length > 0 && (
        <div className="mt-5 px-5 max-sm:px-4">
          <h3 className="text-sm font-semibold text-ink-2">Sent in the last 2 minutes</h3>
          <ul className="mt-1.5 flex flex-col gap-2 text-sm">
            {recent.map(({ k, s, o }) => <Result key={k} s={s} o={o} st={st} />)}
          </ul>
        </div>
      )}
    </section>
  );
}

// the one setting that changes what happens without a press, so its consequence sits right next to it
export function AutoSend({ auto, onAuto, inset = true }: { auto: boolean; onAuto: (v: boolean) => void; inset?: boolean }) {
  return (
    <div className={`flex items-start gap-3 ${inset ? 'mx-5 mt-5 border-t border-line pt-4 max-sm:mx-4' : ''}`}>
      <div className="min-w-0 flex-1">
        <label htmlFor={inset ? 'auto-send' : 'auto-send-settings'} className="text-sm font-semibold">Auto-send suggestions</label>
        <p className="text-sm text-ink-3">
          {auto
            ? 'On. Swaps and reroutes go to the driver’s app as soon as they’re suggested. Calls to drivers still need you.'
            : 'Off. Nothing goes to a driver until you press Send.'}
        </p>
      </div>
      <Switch.Root id={inset ? 'auto-send' : 'auto-send-settings'} checked={auto} onCheckedChange={onAuto} aria-label="Auto-send suggestions"
        className={`relative mt-0.5 h-6 w-10 shrink-0 rounded-full transition-colors duration-150 ${auto ? 'bg-ink' : 'bg-line-strong'}`}>
        <Switch.Thumb className={`block size-[18px] rounded-full bg-panel shadow-sm transition-transform duration-150 ${auto ? 'translate-x-[19px]' : 'translate-x-[3px]'}`} />
      </Switch.Root>
    </div>
  );
}

function Decision({ st, c, now, open, sent, auto, onOpen, onSend, onShow }: {
  st: State; c: Clash; now: number; open: boolean; sent?: Sent; auto: boolean; onOpen: () => void; onSend: (c: Clash) => void; onShow: (s: Selection) => void;
}) {
  const zone = st.zones[c.zoneId]?.name ?? c.zoneName;
  const hold = c.action === 'hold' || !c.to;
  const what = hold ? 'Call the driver' : c.action === 'swap' ? `Do ${c.to!.name} first, then come back` : `Park at ${c.to!.name} and walk`;
  const state = sent?.status === 'sent' ? 'Sent' : sent?.status === 'sending' ? 'Sending' : sent?.status === 'unconfirmed' ? 'Not confirmed' : null;
  const id = `d-${c.vehicleId}`;
  const strip = stripFor(st, c.zoneId);

  return (
    <li className={`rounded-xl transition-shadow duration-150 ${open ? 'lift bg-panel' : 'hover:bg-panel/60'}`}>
      <button type="button" onClick={onOpen} aria-expanded={open} aria-controls={id}
        className="grid w-full grid-cols-[60px_1fr_auto] items-start gap-3 rounded-xl px-3 py-3 text-left">
        <span className="flex flex-col">
          <span className="text-xs text-ink-3">{c.etaS < 15 ? 'Arriving' : 'Arrives in'}</span>
          <span className="data text-lg font-semibold leading-6">{arrives(c.etaS)}</span>
        </span>
        <span className="min-w-0">
          <span className="block text-sm"><b className="data font-semibold">{c.vehicleId}</b> <span className="text-ink-3">to</span> {zone}</span>
          <span className="block text-sm font-semibold text-conflict">May wait about <span className="data">{roughMin(c.waitS)}</span> for a bay</span>
          {!open && (
            <span className="mt-0.5 block truncate text-sm text-ink-2">
              {hold ? <><span className="text-ink-3">Outside CurbPulse:</span> call the driver</> : <><span className="text-ink-3">Suggested:</span> {what}</>}
            </span>
          )}
        </span>
        <span className="flex items-center gap-2 pt-0.5">
          {state && <span className={`text-xs font-semibold ${state === 'Not confirmed' ? 'text-ink' : 'text-ink-2'}`}>{state}</span>}
          <ChevronDown size={16} strokeWidth={1.75} aria-hidden className={`text-ink-3 transition-transform duration-150 ${open ? 'rotate-180' : ''}`} />
        </span>
      </button>

      {open && (
        <div id={id} className="px-3 pb-3.5 pl-[84px] max-sm:pl-3">
          <p className="text-xs text-ink-3">{zone} has {strip.cap} {strip.cap === 1 ? 'bay' : 'bays'}. Who&apos;s parked now, and who gets there when:</p>
          <div className="mt-1.5 overflow-x-auto pb-1">
            <CurbStrip s={strip} name={zone} size="md" focus={c.vehicleId} />
          </div>
          {hold ? (
            <HoldAdvice c={c} zone={zone} strip={strip} now={now} auto={auto} />
          ) : (
            <div className="mt-3">
              <p className="text-xs text-ink-3">Suggested</p>
              <p className="text-md font-semibold">{what}</p>
              <p className="mt-0.5 text-sm text-ink-3">{cost(c)}{c.savedS >= 60 && <> Saves about <span className="data">{roughMin(c.savedS)}</span> of waiting.</>}</p>
            </div>
          )}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {!hold && <Command c={c} sent={sent} onSend={onSend} auto={auto} />}
            <button type="button" onClick={() => onShow({ kind: 'van', id: c.vehicleId })}
              className="flex h-10 items-center gap-1.5 rounded-lg px-3 text-sm text-ink-2 hover:bg-sunk hover:text-ink">
              <MapPin size={16} strokeWidth={1.75} aria-hidden /> Show on map
            </button>
          </div>
          {!hold && !sent && !auto && (
            <p className="mt-2 text-xs text-ink-3">Send puts this plan on {c.vehicleId}&apos;s driver app. The row stays until the van&apos;s plan changes.</p>
          )}
        </div>
      )}
    </li>
  );
}

// when there's nothing to send: say what we know, what we can't know, and what to tell the driver.
// it reads like a note, never a button, because the call happens outside curbpulse.
function HoldAdvice({ c, zone, strip, now, auto }: { c: Clash; zone: string; strip: Strip; now: number; auto: boolean }) {
  const parked = [...strip.parked.map((p) => p.id), ...strip.over];
  const ahead = [...strip.fits, ...strip.waits].filter((a) => a.id !== c.vehicleId && a.etaS < c.etaS).sort((a, b) => a.etaS - b.etaS).map((a) => a.id);
  const freeAt = hhmm(now + (c.etaS + c.waitS) * 1000);
  const list = (ids: string[]) => ids.length <= 1 ? ids.join('') : `${ids.slice(0, -1).join(', ')} and ${ids[ids.length - 1]}`;
  return (
    <div className="mt-3 rounded-xl border border-line px-3.5 py-3 text-sm">
      <p className="text-xs font-semibold text-ink-3">Outside CurbPulse</p>
      <p className="mt-1 flex items-center gap-2 text-md font-semibold">
        <PhoneOutgoing size={17} strokeWidth={1.75} aria-hidden className="shrink-0 text-ink-2" /> Phone {c.vehicleId}&apos;s driver yourself
      </p>
      <dl className="mt-2.5 flex flex-col gap-2.5">
        <div>
          <dt className="font-semibold">What to tell them</dt>
          <dd className="text-ink-2">Don&apos;t double-park at {zone}. Circle or wait somewhere legal nearby, and aim to pull in <span className="font-semibold text-ink">in about <span className="data">{roughMin(c.etaS + c.waitS)}</span></span> (around <span className="data">{freeAt}</span>), when a bay should come free.</dd>
        </div>
        <div>
          <dt className="font-semibold">What CurbPulse knows</dt>
          <dd className="text-ink-2">
            {zone} has {strip.cap} {strip.cap === 1 ? 'bay' : 'bays'}.{parked.length > 0 && <> {list(parked)} {parked.length === 1 ? 'is' : 'are'} parked now.</>}
            {ahead.length > 0 && <> {list(ahead)} should get there first.</>} So {c.vehicleId} would wait about <span className="data">{roughMin(c.waitS)}</span>.
          </dd>
        </div>
        <div>
          <dt className="font-semibold">What it can&apos;t tell</dt>
          <dd className="text-ink-2">Whether there&apos;s a legal place to wait, or whether this drop can move later in the route. No other zone within 900 m has room and no later stop can go first, so there&apos;s nothing to send.</dd>
        </div>
      </dl>
      <p className="mt-2.5 text-xs text-ink-3">CurbPulse can&apos;t place the call. Use your usual phone or radio.{auto && ' Auto-send skips this one.'}</p>
    </div>
  );
}

function cost(c: Clash) {
  if (c.action === 'swap') return c.extraDriveS >= 30 ? `About ${roughMin(c.extraDriveS)} more driving.` : 'About the same driving.';
  return `${duration(c.walkS)} walking there and back${c.extraDriveS >= 30 ? `, ${roughMin(c.extraDriveS)} more driving` : ''}.`;
}

// before a send there's only the button. after it, what the pipeline confirmed and nothing more.
function Command({ c, sent, onSend, auto }: { c: Clash; sent?: Sent; onSend: (c: Clash) => void; auto: boolean }) {
  if (!sent) {
    if (auto) return <p className="text-sm text-ink-3">Auto-send is on, so this goes to the driver&apos;s app on its own.</p>;
    return (
      <button type="button" onClick={() => onSend(c)}
        className="flex h-10 items-center gap-2 rounded-lg bg-ink px-4 text-sm font-semibold text-panel hover:bg-ink-2 active:translate-y-px">
        <Send size={16} strokeWidth={2} aria-hidden /> Send to {c.vehicleId}
      </button>
    );
  }
  if (sent.status === 'sending') {
    return <p role="status" className="flex h-10 items-center gap-2 text-sm text-ink-2"><LoaderCircle size={16} strokeWidth={2} aria-hidden className="motion-safe:animate-spin" /> Sending to {c.vehicleId}…</p>;
  }
  if (sent.status === 'unconfirmed') {
    return (
      <div role="status" className="basis-full text-sm">
        <p><b className="font-semibold">Not confirmed.</b> <span className="text-ink-2">It may or may not have reached {c.vehicleId}. Check its plan before sending again.</span></p>
        <button type="button" onClick={() => onSend(c)} className="mt-2 flex h-9 items-center gap-2 rounded-lg border border-line-strong bg-panel px-3 font-semibold hover:border-ink-3">
          <RotateCw size={14} strokeWidth={2} aria-hidden /> Send again
        </button>
      </div>
    );
  }
  return (
    <p role="status" className="flex min-h-10 items-center gap-2.5 rounded-lg bg-sunk px-3 py-2 text-sm">
      <span aria-hidden className="grid size-5 shrink-0 place-items-center rounded-full bg-ink text-panel"><Check size={12} strokeWidth={3} /></span>
      <span><b className="font-semibold">{sent.auto ? 'Auto-sent' : 'Sent'} at <span className="data">{hhmm(sent.at)}</span>.</b> <span className="text-ink-2">Waiting for {c.vehicleId}&apos;s plan to change.</span></span>
    </p>
  );
}

function Result({ s, o, st }: { s: Sent; o?: Outcome; st: State }) {
  const z = st.zones[s.zoneId]?.name ?? s.zoneId;
  return (
    <li className="flex items-start gap-2.5">
      <span aria-hidden className={`mt-0.5 grid size-4 shrink-0 place-items-center rounded-full ${o ? 'bg-ink text-panel' : 'border border-ink-3 text-ink-3'}`}><Check size={10} strokeWidth={3} /></span>
      <span className="text-ink-2">
        {o?.kind === 'plan-changed'
          ? <><b className="font-semibold text-ink">Plan changed.</b> {o.vehicleId} now goes to {s.to} instead of waiting at {z}.</>
          : o?.kind === 'cleared'
            ? <><b className="font-semibold text-ink">Cleared on its own.</b> A bay freed up at {z}. The command to {s.to} was still sent.</>
            : <>Sent to {s.to} at <span className="data">{hhmm(s.at, true)}</span>. The {z} warning is gone; no plan change back yet.</>}
      </span>
    </li>
  );
}
