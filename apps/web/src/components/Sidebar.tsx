"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Logo } from "./Logo";

const nav = [
  { href: "/home", label: "Home" },
  { href: "/jobs", label: "Find jobs" },
  { href: "/map/acme-fintech", label: "Company maps", match: "/map" },
  { href: "/referrals", label: "Referrals" },
  { href: "/agents", label: "Apply agents" },
  { href: "/tracker", label: "Tracker" },
  { href: "/decoder", label: "Rejection decoder" },
  { href: "/referrer", label: "Referrer inbox" },
  { href: "/profile", label: "Profile & CV" },
  { href: "/employer", label: "For employers" },
];

type Target = { slug: string; company: string; role: string; swatch: string };

export function Sidebar({ targets }: { targets: Target[] }) {
  const path = usePathname();
  return (
    <nav aria-label="Main" className="flex w-full flex-col gap-7 bg-sidebar px-4 py-6 md:w-[260px] md:shrink-0">
      <Link href="/" aria-label="ReferOrg home" className="px-2"><Logo /></Link>

      <div className="flex flex-col gap-0.5 font-semibold">
        {nav.map((n) => {
          const active = n.href === "/referrals" ? path === "/referrals" : path.startsWith(n.match ?? n.href);
          return (
            <Link key={n.href} href={n.href}
              className={`rounded-md px-2 py-2.5 ${active ? "bg-card-2 text-ink" : "text-muted hover:text-ink"}`}>
              {n.label}
            </Link>
          );
        })}
      </div>

      <div className="flex flex-col gap-3 rounded-xl bg-ground p-4">
        <div className="text-[15px] font-bold text-muted">Companies</div>
        {targets.map((t) => (
          <Link key={t.slug} href={`/map/${t.slug}`} className="flex items-center gap-2.5">
            <span className="size-10 shrink-0 rounded" style={{ background: t.swatch }} />
            <span>
              <span className="block text-base font-semibold leading-tight">{t.company}</span>
              <span className="block text-[15px] text-muted">{t.role}</span>
            </span>
          </Link>
        ))}
      </div>

      <Link href="/login" className="rounded-md px-2 py-2 font-semibold text-muted hover:text-ink">Account</Link>

    </nav>
  );
}
