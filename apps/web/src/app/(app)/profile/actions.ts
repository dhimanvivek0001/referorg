"use server";
import { revalidatePath } from "next/cache";
import { candidateProfiles, deleteAccount, respondIntro, RuleError } from "@referorg/db";
import { redirect } from "next/navigation";
import { createSupabaseServer } from "@/lib/supabase/server";
import { getDb } from "@/lib/server/db";
import { requireUser } from "@/lib/server/auth";
import { safely } from "@/lib/server/action";

const list = (s: string) => s.split(",").map((x) => x.trim()).filter(Boolean).slice(0, 10);

export async function saveProfile(input: { headline: string; years: string; cities: string; roles: string; salaryFloor: string; cv: string }) {
  const user = await requireUser("/profile");
  return safely(async () => {
    const cv = input.cv.trim();
    if (cv.length > 30_000) throw new RuleError("Your CV text is too long. Keep it under about 6 pages.");
    const years = input.years ? Number(input.years) : null;
    if (years !== null && (Number.isNaN(years) || years < 0 || years > 50)) throw new RuleError("Years of experience should be between 0 and 50.");
    const floor = input.salaryFloor ? Number(input.salaryFloor.replace(/[^0-9]/g, "")) : null;
    const values = {
      userId: user.id, headline: input.headline.trim().slice(0, 160) || null, yearsExperience: years,
      cities: list(input.cities), targetRoles: list(input.roles), salaryFloorInr: floor || null, cvText: cv || null, updatedAt: new Date(),
    };
    await getDb().insert(candidateProfiles).values(values).onConflictDoUpdate({ target: candidateProfiles.userId, set: values });
    revalidatePath("/profile");
  }, "Saved. Fit scores will update when you open a company map.");
}

/** Near-miss pool: candidates choose whether employers can find them (anonymously). */
export async function setOpenToPool(open: boolean) {
  const user = await requireUser("/profile");
  return safely(async () => {
    await getDb().insert(candidateProfiles).values({ userId: user.id, openToPool: open })
      .onConflictDoUpdate({ target: candidateProfiles.userId, set: { openToPool: open, updatedAt: new Date() } });
    revalidatePath("/profile");
  }, open ? "You're in the pool. Employers can ask for an intro; they won't see your name unless you accept." : "You're out of the pool.");
}

export async function answerIntro(introId: string, accept: boolean) {
  const user = await requireUser("/profile");
  const res = await safely(() => respondIntro(getDb(), { candidateId: user.id, introId, accept }),
    accept ? "Accepted. They can now see your name and email." : "Declined. They won't see who you are.");
  revalidatePath("/profile");
  return res;
}

/**
 * Delete my account: erase personal data, remove the login, sign out.
 * Removing the login needs SUPABASE_SERVICE_ROLE_KEY (server only, never in the browser).
 */
export async function deleteMyAccount(confirmText: string): Promise<{ ok: false; error: string } | never> {
  const user = await requireUser("/profile");
  if (confirmText.trim().toUpperCase() !== "DELETE") return { ok: false, error: 'Type DELETE to confirm.' };
  if (user.demo) return { ok: false, error: "This is the demo account (no login set up), so it can't be deleted." };

  const { authUserId } = await deleteAccount(getDb(), user.id);

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (authUserId && url && serviceKey) {
    const res = await fetch(`${url}/auth/v1/admin/users/${authUserId}`, {
      method: "DELETE", headers: { apikey: serviceKey, authorization: `Bearer ${serviceKey}` },
    }).catch((e) => { console.error("[delete account] login removal failed", e); return null; });
    if (res && !res.ok) console.error("[delete account] login removal failed", res.status);
  } else if (authUserId) {
    console.warn("[delete account] SUPABASE_SERVICE_ROLE_KEY not set: personal data erased, but the login still exists");
  }

  const supabase = await createSupabaseServer();
  await supabase.auth.signOut();
  redirect("/?deleted=1");
}
