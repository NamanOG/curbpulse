'use client';
import type { FleetStats } from '@/lib/types';
import NumberFlow from '@number-flow/react';
import { minutes } from '@/lib/format';

// the three numbers that matter, written big across the bottom of the street
export function Numbers({ stats, compact = false }: { stats: FleetStats | null; compact?: boolean }) {
  return (
    <dl className={compact ? 'grid grid-cols-3 gap-3' : 'flex flex-wrap items-end gap-x-10 gap-y-4'}>
      <Figure label="Lost at the curb" value={stats ? Math.round(stats.wastedS / 60) : null} unit="min" tone="text-clash" compact={compact}
        note={stats ? `${minutes(stats.circlingS)} circling, ${minutes(stats.doubleParkedS)} double parked` : 'waiting for vans'} />
      <Figure label="Saved by heads ups" value={stats ? Math.round(stats.savedS / 60) : null} unit="min" tone="text-ok" note="waiting the vans skipped" compact={compact} />
      <Figure label="Clashes dodged" value={stats ? stats.clashesAverted : null} unit={stats ? `of ${stats.clashesPredicted}` : ''} tone="text-cream" note="seen coming, then fixed" compact={compact} />
    </dl>
  );
}

function Figure({ label, value, unit, tone, note, compact }: { label: string; value: number | null; unit: string; tone: string; note: string; compact: boolean }) {
  return (
    <div>
      <dt className="label">{label}</dt>
      <dd>
        <span className={`serif flex items-baseline gap-1.5 ${tone}`}>
          <span className={`leading-[0.95] ${compact ? 'text-[40px]' : 'text-[64px]'}`}>{value == null ? '–' : <NumberFlow value={value} />}</span>
          <span className={`text-cream-2 ${compact ? 'text-[15px]' : 'text-[22px]'}`}>{unit}</span>
        </span>
        {!compact && <span className="block text-[12px] text-cream-3">{note}</span>}
      </dd>
    </div>
  );
}
