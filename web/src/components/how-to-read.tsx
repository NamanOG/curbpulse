'use client';
// a paper note pinned to the corner of the map for first-time visitors. it remembers when you've closed it.
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState } from 'react';

const KEY = 'curbpulse:how-to-read';

export function HowToRead() {
  const [open, setOpen] = useState(false);
  useEffect(() => { try { setOpen(localStorage.getItem(KEY) !== 'closed'); } catch { setOpen(true); } }, []);
  const close = () => { setOpen(false); try { localStorage.setItem(KEY, 'closed'); } catch {} };

  return (
    <AnimatePresence initial={false} mode="wait">
      {open ? (
        <motion.div key="note" initial={{ opacity: 0, y: -10, rotate: 0 }} animate={{ opacity: 1, y: 0, rotate: 1.2 }} exit={{ opacity: 0, y: -10 }}
          transition={{ type: 'spring', stiffness: 260, damping: 24 }}
          className="paper relative w-[260px] rounded-[2px] px-4 pb-3.5 pt-5">
          <span aria-hidden className="absolute left-1/2 top-2 size-2.5 -translate-x-1/2 rounded-full bg-[radial-gradient(circle_at_35%_30%,#ffe2a0,#c8862e_55%,#6b4214)] shadow-[1px_2px_2px_rgb(0_0_0/0.45)]" />
          <p className="serif text-[20px] leading-tight">How to read the street</p>
          <ul className="mt-2 flex flex-col gap-1.5 text-[12.5px] text-paper-ink-2">
            <Row dot="bg-kerb ring-2 ring-kerb/30">A van driving, number and speed</Row>
            <Row dot="bg-paper ring-2 ring-inset ring-paper-ink-2">A van parked</Row>
            <Row dot="bg-clash ring-2 ring-clash/30">Heading for a curb that will be full</Row>
            <Row dot="rounded-none border-2 border-dashed border-[#3c9a4b] bg-transparent">A loading zone, its colour says how full</Row>
            <Row dot="bg-found">A curb the vans found on their own</Row>
          </ul>
          <button type="button" onClick={close} className="mt-3 text-[12px] font-semibold underline decoration-paper-rule underline-offset-4 hover:decoration-paper-ink">Got it</button>
        </motion.div>
      ) : (
        <motion.button key="pill" type="button" onClick={() => setOpen(true)} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
          className="rounded-full bg-night-2/90 px-3 py-1.5 text-[12px] text-cream-2 ring-1 ring-rule-strong backdrop-blur hover:text-cream">
          How to read this
        </motion.button>
      )}
    </AnimatePresence>
  );
}

function Row({ dot, children }: { dot: string; children: React.ReactNode }) {
  return (
    <li className="flex items-center gap-2.5">
      <span aria-hidden className={`block size-2.5 shrink-0 rounded-full ${dot}`} />
      {children}
    </li>
  );
}
