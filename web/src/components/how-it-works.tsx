'use client';
// "how CurbPulse works": a proper popup in the middle of the screen, so nobody misses it.
// opens by itself on the first visit, and again from the help button. a native dialog, so focus, escape and the backdrop just work.
import { useEffect, useRef } from 'react';
import { PhoneOutgoing, Send, X } from 'lucide-react';
import { ZoneQueue, ZoneStatusLine, type Strip } from './curb-strip';
import { CurbMark, VanBadge, ZonePin } from './marks';

// same made-up zone as the map key: 2 bays, 1 parked, 1 on the way that gets a bay, 1 that may wait
const SAMPLE: Strip = { cap: 2, parked: [{ id: 'VAN-06', leavesS: 0 }], over: [], fits: [{ id: 'VAN-02', etaS: 60 }], waits: [{ id: 'VAN-01', etaS: 90, waitS: 120 }] };

const Step = ({ n, title, children }: { n: number; title: string; children: React.ReactNode }) => (
  <li className="flex gap-3">
    <span className="grid size-6 shrink-0 place-items-center rounded-full bg-sunk text-xs font-semibold text-ink-2" aria-hidden>{n}</span>
    <div className="min-w-0 flex-1">
      <p className="font-semibold text-ink">{title}</p>
      <div className="mt-0.5 text-ink-2">{children}</div>
    </div>
  </li>
);

export function HowItWorks({ open, onClose, via }: { open: boolean; onClose: () => void; via: string }) {
  const ref = useRef<HTMLDialogElement>(null);
  const done = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) { d.showModal(); done.current?.focus(); d.querySelector('.scroll-thin')?.scrollTo({ top: 0 }); }
    if (!open && d.open) d.close();
  }, [open]);

  return (
    <dialog ref={ref} onClose={onClose} aria-labelledby="how-h" aria-describedby="how-d"
      onClick={(e) => { if (e.target === ref.current) onClose(); }}
      className="m-auto max-h-[min(720px,calc(100dvh-32px))] w-[520px] max-w-[calc(100vw-32px)] flex-col overflow-hidden rounded-2xl border border-line bg-panel p-0 text-ink lift open:flex">
      <div className="flex items-center justify-between border-b border-line py-2 pl-5 pr-2">
        <h2 id="how-h" className="text-md font-semibold">How CurbPulse works</h2>
        <button type="button" onClick={onClose} aria-label="Close" className="grid size-10 place-items-center rounded-lg text-ink-2 hover:bg-sunk hover:text-ink">
          <X size={18} strokeWidth={1.75} aria-hidden />
        </button>
      </div>

      <div className="scroll-thin min-h-0 flex-1 overflow-y-auto px-5 py-5 text-sm">
        <p id="how-d" className="text-ink-2">
          CurbPulse watches delivery vans heading to loading zones and warns you, up to 10 minutes ahead, when a van will
          get there and find every bay taken. This is a <b className="font-semibold text-ink">simulated fleet</b>: 8 test vans streamed through {via}. No real drivers.
        </p>

        <ol className="mt-5 flex flex-col gap-4">
          <Step n={1} title="Check Needs attention">
            Each row is a van that may have to wait for a bay. When the list is empty, no van should have to wait.
          </Step>
          <Step n={2} title="Open a row to see the zone">
            <p>Every zone says in plain words how many bays are free and whether a van may wait:</p>
            <div className="mt-2 rounded-xl bg-sunk px-3 py-2.5">
              <ZoneStatusLine s={SAMPLE} />
              <div className="mt-2"><ZoneQueue s={SAMPLE} /></div>
            </div>
            <p className="mt-2">Free means no van is seen in the bay right now. Arrivals and waits are predictions.</p>
          </Step>
          <Step n={3} title="Act on the suggestion">
            <p className="flex items-start gap-2"><Send size={16} strokeWidth={1.75} aria-hidden className="mt-0.5 shrink-0 text-ink-3" />
              <span><b className="font-semibold text-ink">Send</b> puts the suggested swap or reroute on that driver&apos;s app. Nothing goes out until you press it.</span></p>
            <p className="mt-1.5 flex items-start gap-2"><PhoneOutgoing size={16} strokeWidth={1.75} aria-hidden className="mt-0.5 shrink-0 text-ink-3" />
              <span>When there&apos;s nothing to send, the row tells you what to say and you phone the driver yourself. CurbPulse can&apos;t place calls.</span></p>
          </Step>
          <Step n={4} title="Use the map when you need it">
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1"><ZonePin tone="free" /> Zones, coloured by status. <VanBadge size={18} /> Vans. <VanBadge size={18} conflict /> A van that may wait. <CurbMark size={18} /> A discovered curb.</p>
            <p className="mt-1">Open <b className="font-semibold text-ink">Map key</b> on the map for every mark and line.</p>
          </Step>
        </ol>
      </div>

      <div className="flex items-center justify-between gap-3 border-t border-line px-5 py-3">
        <p className="text-xs text-ink-3">Reopen it any time from the ? button.</p>
        <button ref={done} type="button" onClick={onClose} className="h-10 shrink-0 whitespace-nowrap rounded-lg bg-ink px-4 text-sm font-semibold text-panel hover:opacity-90">Got it</button>
      </div>
    </dialog>
  );
}
