"use server";
import { revalidatePath } from "next/cache";
import { createReferralRequest } from "@referorg/db";
import { getDb } from "@/lib/server/db";
import { requireUser } from "@/lib/server/auth";
import { safely, type ActionResult } from "@/lib/server/action";

export async function requestReferral(input: { referrerId: string; jobId: string; payWith: "points" | "fee"; note: string }): Promise<ActionResult> {
  const user = await requireUser("/referrals");
  const res = await safely(
    () => createReferralRequest(getDb(), { candidateId: user.id, ...input }),
    "Request sent. You'll be refunded automatically if nobody refers you within 7 days.",
  );
  revalidatePath("/referrals");
  return res;
}
