"use client";
import { useState } from "react";
import { createSupabaseBrowser } from "@/lib/supabase/client";

export function LoginButtons({ next }: { next: string }) {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const supabase = createSupabaseBrowser();
  const redirectTo = () => `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}`;

  const oauth = async (provider: "google" | "linkedin_oidc") => {
    setBusy(true);
    await supabase.auth.signInWithOAuth({ provider, options: { redirectTo: redirectTo() } });
  };

  const magic = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const { error } = await supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: redirectTo() } });
    setBusy(false);
    if (!error) setSent(true);
  };

  if (sent) return <p className="rounded-xl bg-card p-5">Check <b>{email}</b> for your sign-in link.</p>;

  return (
    <div className="flex flex-col gap-3">
      <button disabled={busy} onClick={() => oauth("google")} className="min-h-12 rounded-full bg-ink font-bold text-ground disabled:opacity-60">Continue with Google</button>
      <button disabled={busy} onClick={() => oauth("linkedin_oidc")} className="min-h-12 rounded-full bg-[#0A66C2] font-bold text-white disabled:opacity-60">Continue with LinkedIn</button>
      <div className="my-1 text-center text-[15px] text-muted">or</div>
      <form onSubmit={magic} className="flex flex-col gap-2.5">
        <label htmlFor="email" className="text-base font-semibold">Email</label>
        <input id="email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)}
          placeholder="you@example.com" className="h-12 rounded-full bg-card px-5 outline-none ring-lime focus:ring-2" />
        <button disabled={busy} className="min-h-12 rounded-full bg-lime font-bold text-ground disabled:opacity-60">Email me a sign-in link</button>
      </form>
    </div>
  );
}
