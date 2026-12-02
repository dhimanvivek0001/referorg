import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { users } from "@referorg/db";
import { getDb } from "./db";
import { authEnabled } from "../supabase/config";
import { createSupabaseServer } from "../supabase/server";

export type CurrentUser = { id: string; email: string; fullName: string; demo: boolean };

const DEMO_EMAIL = "candidate@example.com";

/** Returns the signed-in user (our own `users` row), creating it on first login. */
export async function getCurrentUser(): Promise<CurrentUser | null> {
  const db = getDb();

  if (!authEnabled) {
    // Never on the live site: every visitor would share the sample account.
    if (process.env.NODE_ENV === "production" && process.env.ALLOW_DEMO_MODE !== "1") {
      console.error("[auth] Supabase keys missing in production: login disabled. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY.");
      return null;
    }
    // Demo mode (your laptop only): no login set up yet, act as the sample candidate from the seed data.
    const [u] = await db.select().from(users).where(eq(users.email, DEMO_EMAIL)).limit(1);
    return u ? { id: u.id, email: u.email, fullName: u.fullName, demo: true } : null;
  }

  const supabase = await createSupabaseServer();
  const { data } = await supabase.auth.getUser();
  const au = data.user;
  if (!au?.email) return null;

  const [existing] = await db.select().from(users).where(eq(users.authUserId, au.id)).limit(1);
  if (existing) return { id: existing.id, email: existing.email, fullName: existing.fullName, demo: false };

  const fullName = (au.user_metadata?.full_name as string) || (au.user_metadata?.name as string) || au.email.split("@")[0];
  const [row] = await db
    .insert(users)
    .values({ authUserId: au.id, email: au.email, fullName })
    .onConflictDoUpdate({ target: users.email, set: { authUserId: au.id } })
    .returning();
  return { id: row.id, email: row.email, fullName: row.fullName, demo: false };
}

export async function requireUser(nextPath: string): Promise<CurrentUser> {
  const u = await getCurrentUser();
  if (!u) redirect(`/login?next=${encodeURIComponent(nextPath)}`);
  return u;
}
