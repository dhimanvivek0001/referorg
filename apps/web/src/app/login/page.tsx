import Link from "next/link";
import { Logo } from "@/components/Logo";
import { authEnabled } from "@/lib/supabase/config";
import { LoginButtons } from "./LoginButtons";
import { getCurrentUser } from "@/lib/server/auth";

export const metadata = { title: "Sign in | ReferOrg" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const { next = "/agents", error } = await searchParams;
  const safeNext = next.startsWith("/") && !next.startsWith("//") ? next : "/agents";
  const user = authEnabled ? await getCurrentUser() : null;

  return (
    <div className="dawn flex min-h-screen items-center justify-center px-6">
      <div className="flex w-full max-w-md flex-col gap-6 rounded-2xl bg-ground/95 p-8">
        <Link href="/"><Logo /></Link>
        <div>
          <h1 className="font-display text-4xl font-black leading-tight">Find your way in.</h1>
          <p className="mt-2 text-muted">Sign in to save targets, run agents and request referrals.</p>
        </div>
        {error && <p className="rounded-md bg-card p-3 text-base">Sign-in didn&apos;t work. Please try again.</p>}
        {user ? (
          <div className="flex flex-col gap-3 rounded-xl bg-card p-5">
            <span>Signed in as <b>{user.email}</b></span>
            <Link href={safeNext} className="rounded-full bg-lime px-5 py-3 text-center font-bold text-ground">Continue</Link>
            <form action="/auth/signout" method="post">
              <button className="w-full rounded-full border border-[#727272] px-5 py-3 font-semibold">Sign out</button>
            </form>
          </div>
        ) : authEnabled ? (
          <LoginButtons next={safeNext} />
        ) : (
          <div className="flex flex-col gap-3 rounded-xl bg-card p-5 text-base">
            <b>Demo mode</b>
            <span className="text-muted">Login isn&apos;t connected yet (no Supabase keys in .env). You&apos;re using the sample candidate account.</span>
            <Link href={safeNext} className="rounded-full bg-lime px-5 py-3 text-center font-bold text-ground">Continue as demo user</Link>
          </div>
        )}
        <p className="text-[15px] text-muted">By continuing you agree to the <Link href="/terms" className="underline">Terms</Link> and <Link href="/privacy" className="underline">Privacy Policy</Link>. We never post or message anyone without your approval.</p>
      </div>
    </div>
  );
}
