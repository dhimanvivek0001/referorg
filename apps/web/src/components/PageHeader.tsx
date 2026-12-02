export function PageHeader({ eyebrow, title, children }: { eyebrow: string; title: string; children?: React.ReactNode }) {
  return (
    <header className="dawn flex flex-col gap-3 px-8 pb-10 pt-10">
      <div className="text-base font-bold text-[#E6F0EA]">{eyebrow}</div>
      <h1 className="font-display text-[clamp(36px,5vw,60px)] font-black leading-[1.05] tracking-tight">{title}</h1>
      {children && <div className="max-w-3xl text-[#E6F0EA]">{children}</div>}
    </header>
  );
}

export function Card({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <div className={`rounded-xl bg-card p-5 ${className}`}>{children}</div>;
}

export const statusLabel: Record<string, string> = {
  queued: "Queued", awaiting_approval: "Waiting for your OK", applied: "Applied", skipped: "Skipped",
  acknowledged: "Acknowledged", interview: "Interview", offer: "Offer", hired: "Hired", rejected: "Rejected", closed: "Closed",
  requested: "Requested", accepted: "Accepted", declined: "Declined", submitted: "Referred", expired: "Expired", refunded: "Refunded", disputed: "Disputed",
};

export const statusTone: Record<string, string> = {
  interview: "text-gold", offer: "text-gold", hired: "text-gold", submitted: "text-gold",
  applied: "text-lime", accepted: "text-lime", requested: "text-sky", awaiting_approval: "text-sky",
  rejected: "text-muted", declined: "text-muted", expired: "text-muted", closed: "text-muted", skipped: "text-muted",
};

export const rupees = (paise: number) => `₹${(paise / 100).toLocaleString("en-IN")}`;
