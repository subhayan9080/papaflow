export function BrandMark({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <rect width="32" height="32" rx="8" fill="var(--accent)" />
      <path d="M8 10.5h5.5a4 4 0 0 1 0 8H10" stroke="var(--accent-fg)" strokeWidth="2.2" strokeLinecap="round" />
      <circle cx="21.5" cy="10.5" r="2.3" fill="var(--accent-fg)" />
      <circle cx="21.5" cy="21.5" r="2.3" fill="var(--accent-fg)" />
      <path d="M13.5 18.5c1.6 2 4 3 6.2 2.4" stroke="var(--accent-fg)" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

export function BrandWord() {
  return (
    <span className="flex items-center gap-2 text-[1.05rem] font-semibold tracking-tight">
      <BrandMark />
      PapaFlow
    </span>
  );
}
