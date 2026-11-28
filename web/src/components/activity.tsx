'use client';
import type { LogLine } from '@/lib/types';
import { hhmm } from '@/lib/format';
import { Section } from './section';

const MARK: Record<LogLine['kind'], React.ReactNode> = {
  clash: <span className="block size-2.5 border-[1.5px] border-dashed border-conflict" />,
  averted: <svg width="10" height="10" viewBox="0 0 14 14"><path d="M2.5 7.5l3 3 6-7" fill="none" stroke="var(--ink)" strokeWidth="2.4" /></svg>,
  sent: <svg width="10" height="10" viewBox="0 0 10 10"><path d="M1 5h7M5 2l3 3-3 3" fill="none" stroke="var(--ink)" strokeWidth="1.6" /></svg>,
  spot: <svg width="10" height="10" viewBox="0 0 12 12"><path d="M6 0.8 11.2 6 6 11.2 0.8 6Z" fill="var(--found)" /></svg>,
  stop: <span className="block size-2 bg-ink-3" />,
};

export function Activity({ log }: { log: LogLine[] }) {
  return (
    <Section id="activity" title="Activity" note="Since you opened this page. Newest first.">
      {log.length === 0 ? <p className="text-sm text-ink-3">Quiet so far.</p> : (
        <ol className="flex flex-col gap-2" aria-live="polite" aria-relevant="additions">
          {log.slice(0, 25).map((l) => (
            <li key={l.id} className="flex items-start gap-3 text-sm">
              <span className="data w-[60px] shrink-0 pt-px text-xs text-ink-3">{hhmm(l.ts, true)}</span>
              <span aria-hidden className="mt-[5px] grid w-2.5 shrink-0 place-items-center">{MARK[l.kind]}</span>
              <span className={l.kind === 'stop' ? 'text-ink-2' : ''}>{l.text}</span>
            </li>
          ))}
        </ol>
      )}
    </Section>
  );
}
