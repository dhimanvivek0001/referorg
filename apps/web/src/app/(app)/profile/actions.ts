"use server";
import { revalidatePath } from "next/cache";
import { candidateProfiles, RuleError } from "@referorg/db";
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
