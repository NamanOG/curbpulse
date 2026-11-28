// the same bay picture as the map, in html. solid = parked now (seen), dashed = expected,
// plain outline = nothing seen or expected, red past the line = more vans than bays.
export function Bays({ capacity, now, expected, label }: { capacity: number; now: number; expected: number; label: string }) {
  const total = Math.max(capacity, now, expected);
  return (
    <span {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })} className="inline-flex items-center gap-[3px]">
      {Array.from({ length: total }, (_, i) => {
        const over = i >= capacity;
        const cls = i < now ? (over ? 'bay-over-now' : 'bay-now') : i < expected ? (over ? 'bay-over' : 'bay-expected') : 'bay-empty';
        return (
          <span key={i} className="inline-flex items-center gap-[3px]">
            {i === capacity && <span aria-hidden className="mx-[1px] h-3 w-[1.5px] bg-conflict" />}
            <span className={`bay ${cls}`} />
          </span>
        );
      })}
    </span>
  );
}
