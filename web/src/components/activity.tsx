import type { LogLine } from '@/lib/types';

const DOT = { averted: 'bg-ok', clash: 'bg-clash', spot: 'bg-found', stop: 'bg-line-strong' };

export function Activity({ log }: { log: LogLine[] }) {
  const lines = log.filter((l) => l.kind !== 'stop').slice(0, 6);
  return (
    <section aria-labelledby="log-h" className="border-t border-line px-5 py-4">
      <h2 id="log-h" className="label mb-2.5">Recent</h2>
      {lines.length === 0 ? <p className="text-[13px] text-ink-3">Alerts and reroutes will show up here.</p> : (
        <ol className="flex flex-col gap-2">
          {lines.map((l) => (
            <li key={l.id} className="enter flex items-baseline gap-2.5 text-[12.5px] leading-snug">
              <span aria-hidden className={`block size-1.5 shrink-0 translate-y-[-2px] rounded-full ${DOT[l.kind]}`} />
              <span className="text-ink-2">{l.text}</span>
              <time className="num ml-auto shrink-0 text-[11px] text-ink-3">{new Date(l.ts).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: false })}</time>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
