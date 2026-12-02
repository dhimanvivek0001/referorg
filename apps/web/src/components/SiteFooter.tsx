import Link from "next/link";

export function SiteFooter() {
  return (
    <footer className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 border-t border-line px-8 py-8 text-base text-muted">
      <span>© {new Date().getFullYear()} ReferOrg</span>
      <nav className="flex gap-5">
        <Link href="/terms" className="hover:text-ink">Terms</Link>
        <Link href="/privacy" className="hover:text-ink">Privacy</Link>
        <a href="mailto:hello@referorg.com" className="hover:text-ink">Contact</a>
      </nav>
    </footer>
  );
}
