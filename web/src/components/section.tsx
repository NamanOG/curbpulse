// every block in the panel starts the same way: a plain name, a count if it helps, one line on what's in it
export function Section({ id, title, count, note, aside, children }: {
  id: string; title: string; count?: number | null; note?: React.ReactNode; aside?: React.ReactNode; children: React.ReactNode;
}) {
  return (
    <section aria-labelledby={`${id}-h`} className="border-t border-line px-5 py-5 first:border-t-0">
      <div className="flex items-baseline gap-2">
        <h2 id={`${id}-h`} className="text-md font-semibold">{title}</h2>
        {count != null && <span className="data text-sm text-ink-3">{count}</span>}
        {aside && <div className="ml-auto">{aside}</div>}
      </div>
      {note && <p className="mt-1 text-sm text-ink-3">{note}</p>}
      <div className="mt-3">{children}</div>
    </section>
  );
}

// a list row you can pick. picked = ink bar on the left, same as the map's ring
export function Row({ picked, onPick, label, children, tone }: {
  picked: boolean; onPick: () => void; label: string; children: React.ReactNode; tone?: 'conflict' | 'found';
}) {
  const bar = picked ? 'before:bg-ink' : tone === 'conflict' ? 'before:bg-conflict' : tone === 'found' ? 'before:bg-found' : 'before:bg-transparent';
  return (
    <li>
      <button type="button" onClick={onPick} aria-pressed={picked} aria-label={label}
        className={`relative -mx-5 block w-[calc(100%+40px)] px-5 py-3 text-left transition-colors duration-150 before:absolute before:inset-y-0 before:left-0 before:w-[3px] hover:bg-sunk ${picked ? 'bg-sunk' : ''} ${bar}`}>
        {children}
      </button>
    </li>
  );
}
