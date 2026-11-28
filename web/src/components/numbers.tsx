'use client';
import type { FleetStats } from '@/lib/types';
import NumberFlow from '@number-flow/react';
import { minutes } from '@/lib/format';

// the three numbers that matter
export function Numbers({ stats }: { stats: FleetStats | null }) {
  return (
    <dl className="grid grid-cols-3 border-b border-line">
      <Figure label="Lost" value={stats ? Math.round(stats.wastedS / 60) : null} unit="min" tone="text-clash"
        title={stats ? `${minutes(stats.circlingS)} min circling for space, ${minutes(stats.doubleParkedS)} min double parked` : undefined} />
      <Figure label="Saved" value={stats ? Math.round(stats.savedS / 60) : null} unit="min" tone="text-ok" title="Estimated waiting avoided by following alerts" />
      <Figure label="Avoided" value={stats ? stats.clashesAverted : null} unit={stats ? `/ ${stats.clashesPredicted}` : ''} title="Clashes avoided out of clashes predicted" />
    </dl>
  );
}

function Figure({ label, value, unit, tone = 'text-ink', title }: { label: string; value: number | null; unit: string; tone?: string; title?: string }) {
  return (
    <div className="border-r border-line px-5 py-4 last:border-r-0 max-sm:px-4" title={title}>
      <dt className="label">{label}</dt>
      <dd className="mt-1.5 flex items-baseline gap-1">
        <span className={`num text-[28px] font-medium leading-none ${tone}`}>{value == null ? '–' : <NumberFlow value={value} />}</span>
        <span className="text-[12px] text-ink-3">{unit}</span>
      </dd>
    </div>
  );
}
