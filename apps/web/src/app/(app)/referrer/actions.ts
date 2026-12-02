"use server";
import { revalidatePath } from "next/cache";
import { confirmWorkEmail, CODE_TTL_MINUTES, referrerRespond, RuleError, startWorkEmailVerification } from "@referorg/db";
import { mailConfigured, sendEmail } from "@/lib/server/mail";
import { getDb } from "@/lib/server/db";
import { requireUser } from "@/lib/server/auth";
import { safely } from "@/lib/server/action";

export async function respond(requestId: string, action: "accept" | "decline" | "submit") {
  const user = await requireUser("/referrer");
  const res = await safely(() => referrerRespond(getDb(), { referrerUserId: user.id, requestId, action }));
  revalidatePath("/referrer");
  return res;
}

export type SendCodeResult =
  | { ok: true; verificationId: string; email: string; company: string; devCode?: string }
  | { ok: false; error: string };

/** Step 1: email a 6-digit code to the work address. */
export async function sendWorkEmailCode(email: string, jobTitle: string, purpose: "referrer" | "employer" = "referrer"): Promise<SendCodeResult> {
  const user = await requireUser(purpose === "employer" ? "/employer" : "/referrer");
  try {
    const v = await startWorkEmailVerification(getDb(), { userId: user.id, email, jobTitle, purpose });
    await sendEmail(v.email, `Your ReferOrg code: ${v.code}`,
      `Hi ${user.fullName},\n\nYour code to verify that you work at ${v.company.name} is: ${v.code}\n\n` +
      `It expires in ${CODE_TTL_MINUTES} minutes. If you didn't ask for this, you can ignore this email.\n\n— ReferOrg`);
    // Local development only: no email service yet, so show the code on screen.
    const devCode = !mailConfigured() && process.env.NODE_ENV !== "production" ? v.code : undefined;
    return { ok: true, verificationId: v.verificationId, email: v.email, company: v.company.name, devCode };
  } catch (e) {
    if (e instanceof RuleError) return { ok: false, error: e.message };
    console.error(e);
    return { ok: false, error: "We couldn't send the code. Please try again." };
  }
}

/** Step 2: check the code. */
export async function confirmWorkEmailCode(verificationId: string, code: string) {
  const user = await requireUser("/referrer");
  const res = await safely(() => confirmWorkEmail(getDb(), { userId: user.id, verificationId, code }), "You're verified!");
  revalidatePath("/referrer");
  revalidatePath("/employer");
  return res;
}
