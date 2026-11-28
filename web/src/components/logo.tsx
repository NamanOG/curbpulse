'use client';
// the mark: a loading bay seen from above, open to the road, with a van (the yellow dot) pulling in.
// on load the van rolls into the bay. when live, it breathes once every few seconds.
import { motion, useReducedMotion } from 'motion/react';

export function Logo({ size = 22, live = false }: { size?: number; live?: boolean }) {
  const still = useReducedMotion();
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden className="shrink-0 overflow-visible">
      <path d="M19 4.5H7.5A2.5 2.5 0 0 0 5 7v10a2.5 2.5 0 0 0 2.5 2.5H19" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
      {live && !still && (
        <motion.circle cx="14.5" cy="12" r="2.6" fill="var(--kerb)"
          initial={{ opacity: 0.5, scale: 1 }} animate={{ opacity: 0, scale: 2.4 }}
          transition={{ duration: 1.6, repeat: Infinity, repeatDelay: 2.4, ease: 'easeOut' }} style={{ transformOrigin: '14.5px 12px' }} />
      )}
      <motion.circle cy="12" r="2.6" fill="var(--kerb)"
        initial={still ? { cx: 14.5 } : { cx: 24 }} animate={{ cx: 14.5 }}
        transition={{ type: 'spring', stiffness: 170, damping: 22, delay: 0.15 }} />
    </svg>
  );
}
