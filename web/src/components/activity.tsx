import type { LogLine } from '@/lib/types';

const DOT = { averted: 'bg-ok', clash: 'bg-clash', spot: 'bg-found', stop: 'bg-cream-3' };

export function Activity({ log }: { log: LogLine[] }) {
  const lines = log.filter((l) => l.kind !== 'stop').slice(0, 6);
  return (
    <section aria-labelledby="log-h" className="border-t border-rule px-5 py-5">
      <h2 id="log-h" className="serif mb-3 text-[24px] leading-none">Latest on the street</h2>
      {lines.length === 0 ? <p className="text-[13px] text-cream-3">Heads ups and swaps will show up here as they happen.</p> : (
        <ol className="relative flex flex-col gap-2.5 before:absolute before:bottom-1 before:left-[2.5px] before:top-1 before:w-px before:bg-rule-strong">
          {lines.map((l) => (
            <li key={l.id} className="enter relative flex items-baseline gap-3 text-[12.5px] leading-snug">
              <span aria-hidden className={`relative block size-1.5 shrink-0 translate-y-[-1px] rounded-full ring-4 ring-night-2 ${DOT[l.kind]}`} />
              <span className="text-cream-2">{l.text}</span>
              <time className="num ml-auto shrink-0 text-[11px] text-cream-3">{new Date(l.ts).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Kolkata' })}</time>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
