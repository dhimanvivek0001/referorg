/** ReferOrg mark: an org chart where one branch lights up — your referral path. */
export function LogoMark({ size = 34, bg = "#C8F04B", fg = "#17171B" }: { size?: number; bg?: string; fg?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <rect width="32" height="32" rx="9" fill={bg} />
      <circle cx="16" cy="8.5" r="3.2" fill={fg} />
      <path d="M16 11.5v4.5M9 16h7M9 16v3.5" fill="none" stroke={fg} strokeWidth="2.4" strokeLinecap="round" opacity="0.45" />
      <path d="M16 16h7v3.5" fill="none" stroke={fg} strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="9" cy="23" r="2.6" fill="none" stroke={fg} strokeWidth="2" opacity="0.45" />
      <circle cx="23" cy="23.2" r="3.6" fill={fg} />
    </svg>
  );
}

export function Logo() {
  return (
    <span className="flex items-center gap-2.5">
      <LogoMark />
      <span className="font-display text-[28px] font-extrabold tracking-tight">
        refer<span className="text-lime">org</span>
      </span>
    </span>
  );
}
