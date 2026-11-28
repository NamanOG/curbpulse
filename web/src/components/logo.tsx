// the mark: three bays on a curb. two vans parked (solid, we saw them), one expected (outlined).
// it's the same picture the dashboard uses for every zone.
export function Logo({ size = 24 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden className="shrink-0">
      <rect x="2" y="7" width="5.5" height="5.5" rx="0.5" fill="currentColor" />
      <rect x="9.25" y="7" width="5.5" height="5.5" rx="0.5" fill="currentColor" />
      <rect x="17.25" y="7.75" width="4" height="4" rx="0.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <path d="M1.5 16.5H22.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}
