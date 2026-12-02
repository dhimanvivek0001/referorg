import { RuleError } from "@referorg/db";

export type ActionResult = { ok: true; message?: string } | { ok: false; error: string };

/** Runs a server action and turns broken rules into friendly messages instead of crashes. */
export async function safely(fn: () => Promise<unknown>, message?: string): Promise<ActionResult> {
  try {
    await fn();
    return { ok: true, message };
  } catch (e) {
    if (e instanceof RuleError) return { ok: false, error: e.message };
    if (e && typeof e === "object" && "digest" in e) throw e; // let Next.js redirects through
    console.error(e);
    return { ok: false, error: "Something went wrong. Please try again." };
  }
}
