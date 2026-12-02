import Link from "next/link";
import { Logo } from "./Logo";

/** Shared layout for Terms and Privacy: large readable text, no app sidebar. */
export function LegalPage({ title, updated, children }: { title: string; updated: string; children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-ground text-ink">
      <header className="mx-auto flex max-w-3xl items-center justify-between px-6 py-8">
        <Link href="/" aria-label="ReferOrg home"><Logo /></Link>
        <nav className="flex gap-5 font-semibold text-muted">
          <Link href="/terms" className="hover:text-ink">Terms</Link>
          <Link href="/privacy" className="hover:text-ink">Privacy</Link>
        </nav>
      </header>
      <main className="legal mx-auto flex max-w-3xl flex-col gap-5 px-6 pb-20">
        <h1 className="font-display text-[clamp(36px,5vw,56px)] font-black leading-tight">{title}</h1>
        <p className="text-base text-muted">Last updated: {updated}</p>
        {children}
      </main>
    </div>
  );
}
