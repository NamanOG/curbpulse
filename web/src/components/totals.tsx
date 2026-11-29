'use client';
// the cumulative numbers. useful for a pitch, not for a shift, so they live at the bottom and say what they are.
import type { FleetStats } from '@/lib/types';
import { duration } from '@/lib/format';
import { Section } from './section';

export function Totals({ stats }: { stats: FleetStats | null }) {
  return (
    <Section id="totals" title="Since the pipeline started" note="Running totals for the simulated fleet. They reset when the pipeline restarts.">
      {!stats ? <p className="text-sm text-ink-3">No totals yet.</p> : (
        <dl className="flex flex-col gap-4 text-sm">
          <div>
            <dt className="text-ink-2">Time lost near stops <span className="text-ink-3">(estimate)</span></dt>
            <dd className="data mt-0.5 text-lg font-semibold">{duration(stats.wastedS)}</dd>
            <dd className="text-xs text-ink-3">
              <span className="data">{duration(stats.circlingS)}</span> crawling near a stop, <span className="data">{duration(stats.doubleParkedS)}</span> waiting in a zone over capacity. Worked out from GPS speed and position, not measured.
            </dd>
          </div>
          <div>
            <dt className="text-ink-2">Time saved <span className="text-ink-3">(predicted)</span></dt>
            <dd className="data mt-0.5 text-lg font-semibold">{duration(stats.savedS)}</dd>
            <dd className="text-xs text-ink-3">Predicted waiting saved, counted only when a command sent from here was followed by that plan change. Not measured after delivery.</dd>
          </div>
          <div>
            <dt className="text-ink-2">Conflicts</dt>
            <dd className="mt-0.5"><span className="data text-lg font-semibold">{stats.clashesPredicted}</span> predicted, <span className="data font-semibold">{stats.clashesAverted}</span> changed after a command</dd>
            <dd className="text-xs text-ink-3">Not a success rate. Many warnings clear on their own when a bay frees up or the route moves on.</dd>
          </div>
        </dl>
      )}
    </Section>
  );
}
