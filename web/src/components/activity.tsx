'use client';
import type { LogLine } from '@/lib/types';
import { hhmm } from '@/lib/format';
import { Section } from './section';
import { CurbMark } from './marks';
import { Check, CircleStop, Send, TriangleAlert } from 'lucide-react';

const MARK: Record<LogLine['kind'], React.ReactNode> = {
  clash: <TriangleAlert size={14} strokeWidth={2} className="text-conflict" />,
  averted: <Check size={14} strokeWidth={2.25} />,
  sent: <Send size={13} strokeWidth={2} />,
  spot: <CurbMark size={14} />,
  stop: <CircleStop size={13} strokeWidth={1.75} className="text-ink-3" />,
};
export function Activity({ log }: { log: LogLine[] }) {
  return (
    <Section id="activity" title="Activity" note="Since you opened this page. Newest first.">
      {log.length === 0 ? <p className="text-sm text-ink-3">Quiet so far.</p> : (
        <ol className="flex flex-col gap-2" aria-live="polite" aria-relevant="additions">
          {log.slice(0, 25).map((l) => (
            <li key={l.id} className="flex items-start gap-3 text-sm">
              <span className="data w-[60px] shrink-0 pt-px text-xs text-ink-3">{hhmm(l.ts, true)}</span>
              <span aria-hidden className="mt-[3px] grid w-4 shrink-0 place-items-center">{MARK[l.kind]}</span>
              <span className={l.kind === 'stop' ? 'text-ink-2' : ''}>{l.text}</span>
            </li>
          ))}
        </ol>
      )}
    </Section>
  );
}
