'use client';
// the mark: a painted kerb (the yellow blocks) with a heartbeat running along it. the curb's pulse.
// when the feed is live the beat redraws every few seconds, like a monitor.
import { motion, useReducedMotion } from 'motion/react';

export const PULSE = 'M2 12.5H7.5L10 4.5L13.2 16L15.4 9.5L16.8 12.5H22';

export function Logo({ size = 26, live = false }: { size?: number; live?: boolean }) {
  const still = useReducedMotion();
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden className="shrink-0">
      <rect x="2" y="18.5" width="5.5" height="3.5" rx="0.8" fill="var(--kerb)" />
      <rect x="9.25" y="18.5" width="5.5" height="3.5" rx="0.8" fill="var(--kerb)" />
      <rect x="16.5" y="18.5" width="5.5" height="3.5" rx="0.8" fill="var(--kerb)" />
      <path d={PULSE} fill="none" stroke="currentColor" strokeOpacity={0.22} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <motion.path d={PULSE} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"
        initial={{ pathLength: still ? 1 : 0 }}
        animate={{ pathLength: 1 }}
        transition={live && !still ? { duration: 1.1, ease: 'easeInOut', repeat: Infinity, repeatDelay: 2.6 } : { duration: 0.9, ease: 'easeOut' }} />
    </svg>
  );
}
