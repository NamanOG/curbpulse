'use client';
import { useState } from 'react';

const Item = ({ mark, children }: { mark: React.ReactNode; children: React.ReactNode }) => (
  <li className="flex items-center gap-2.5"><span className="grid w-7 shrink-0 place-items-center" aria-hidden>{mark}</span><span>{children}</span></li>
);

export function MapKey() {
  const [open, setOpen] = useState(false);
  return (
    <div className="absolute bottom-3 left-3 z-10 text-xs">
      {open && (
        <div id="map-key" className="mb-2 w-[250px] border border-line-strong bg-panel px-3 py-3 shadow-[0_2px_10px_rgba(23,25,28,0.12)]">
          <p className="mb-2 text-sm font-semibold">Map key</p>
          <ul className="flex flex-col gap-1.5 text-ink-2">
            <Item mark={<svg width="14" height="14"><circle cx="7" cy="7" r="5" fill="var(--ink)" stroke="#fff" strokeWidth="1.5" /></svg>}>Van moving</Item>
            <Item mark={<svg width="14" height="14"><rect x="2" y="2" width="10" height="10" fill="var(--ink)" stroke="#fff" strokeWidth="1.5" /></svg>}>Van stopped</Item>
            <Item mark={<svg width="18" height="18"><circle cx="9" cy="9" r="7.5" fill="none" stroke="var(--conflict)" strokeWidth="2" /><circle cx="9" cy="9" r="4" fill="var(--conflict)" /></svg>}>Van with a predicted conflict</Item>
            <Item mark={<svg width="26" height="6"><path d="M1 3h24" stroke="var(--ink-2)" strokeWidth="2" strokeDasharray="4 3" /></svg>}>Where a van is heading</Item>
            <Item mark={<svg width="26" height="6"><path d="M1 3h24" stroke="var(--conflict)" strokeWidth="2.5" strokeDasharray="4 3" /></svg>}>Heading into a conflict</Item>
            <Item mark={<span className="inline-flex gap-[2px]"><span className="bay bay-now" /><span className="bay bay-expected" /><span className="bay bay-empty" /></span>}>Bays: parked now, expected, unclaimed</Item>
            <Item mark={<span className="inline-flex items-center gap-[2px]"><span className="bay bay-now" /><span className="h-3 w-[1.5px] bg-conflict" /><span className="bay bay-over" /></span>}>More vans expected than bays</Item>
            <Item mark={<svg width="14" height="14"><path d="M7 1 13 7 7 13 1 7Z" fill="var(--found)" stroke="#fff" strokeWidth="1.5" /></svg>}>Discovered curb</Item>
          </ul>
        </div>
      )}
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-controls="map-key"
        className="h-9 border border-line-strong bg-panel px-3 text-sm font-semibold hover:bg-sunk">
        {open ? 'Hide key' : 'Map key'}
      </button>
    </div>
  );
}
