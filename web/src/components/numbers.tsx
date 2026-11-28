import type { FleetStats } from '@/lib/types';
import { minutes } from '@/lib/format';

// the three numbers that matter: time lost at the curb, time we saved, clashes we stopped
export function Numbers({ stats }: { stats: FleetStats | null }) {
  return (
    <div className="grid grid-cols-3 border-b border-line">
      <Figure label="Lost at the curb" value={minutes(stats?.wastedS)} unit="min" note={stats ? `${minutes(stats.circlingS)} circling, ${minutes(stats.doubleParkedS)} double parked` : 'waiting for data'} tone="clash" />
      <Figure label="Saved by alerts" value={minutes(stats?.savedS)} unit="min" note="estimated wait avoided" tone="ok" />
      <Figure label="Clashes avoided" value={stats ? String(stats.clashesAverted) : '–'} unit={stats ? `of ${stats.clashesPredicted}` : ''} note={stats ? `${stats.spotsFound} new curbs found` : ''} />
    </div>
  );
}

function Figure({ label, value, unit, note, tone }: { label: string; value: string; unit: string; note: string; tone?: 'ok' | 'clash' }) {
  const color = tone === 'ok' ? 'text-ok' : tone === 'clash' ? 'text-clash' : 'text-fg';
  return (
    <div className="border-r border-line px-4 py-3 last:border-r-0">
      <div className="text-[11.5px] text-fg-subtle">{label}</div>
      <div className="mt-1 flex items-baseline gap-1">
        <span className={`num text-[26px] font-medium leading-none ${color}`}>{value}</span>
        <span className="text-[12px] text-fg-subtle">{unit}</span>
      </div>
      <div className="mt-1.5 text-[11px] leading-snug text-fg-subtle">{note}</div>
    </div>
  );
}
