/** The wordmark: a lime frame-and-spark mark beside the name. */
export function Logo({ className }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2 ${className ?? ''}`}>
      <svg viewBox="0 0 28 28" width={28} height={28} aria-hidden="true">
        <rect x="1" y="1" width="26" height="26" rx="8" fill="#b8f500" />
        <path
          d="M9 7.5v13h10"
          stroke="#18181c"
          strokeWidth="2.6"
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="18.5" cy="9.5" r="2.2" fill="#18181c" />
      </svg>
      <span className="font-display text-[1.0625rem] font-semibold tracking-[-0.02em] text-ink">
        Lumex Media
      </span>
    </span>
  );
}
