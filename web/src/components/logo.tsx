// the mark: a C drawn as a curb (the same yellow as the curb bar in every zone strip),
// with a pulse running out through its open side. curb + pulse, the name in one picture.
// the pulse takes the text colour, so it works on light and dark without a second file.
export function Mark({ size = 24, className = '' }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden className={`shrink-0 ${className}`}>
      <path d="M17.4 6.4A8.2 8.2 0 1 0 17.4 17.6" fill="none" stroke="var(--kerb)" strokeWidth="3.6" strokeLinecap="round" />
      <path d="M7.6 12.6h2.3l1.6-3.6 2.1 6.6 1.5-3H20.4" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function Wordmark({ size = 24 }: { size?: number }) {
  return (
    <span className="flex items-center gap-1.5" aria-label="CurbPulse">
      <Mark size={size + 4} />
      <span aria-hidden className="text-[19px] font-bold leading-none tracking-[-0.02em]">
        Curb<span className="font-normal">Pulse</span>
      </span>
    </span>
  );
}
