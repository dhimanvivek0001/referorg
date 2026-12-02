"use server";
import { revalidatePath } from "next/cache";
import { employerReject, employerSetStatus, requestIntro, type RejectionCategory } from "@referorg/db";
import { getDb } from "@/lib/server/db";
import { requireUser } from "@/lib/server/auth";
import { safely, type ActionResult } from "@/lib/server/action";

export async function rejectWithReason(input: { applicationId: string; category: RejectionCategory; tags: string[]; detail: string; nearMiss: boolean }): Promise<ActionResult> {
  const user = await requireUser("/employer");
  const res = await safely(() => employerReject(getDb(), { employerUserId: user.id, ...input }), "Reason sent. The candidate gets it with tips on what to improve.");
  revalidatePath("/employer");
  return res;
}

export async function moveForward(applicationId: string, status: "acknowledged" | "interview" | "offer" | "hired"): Promise<ActionResult> {
  const user = await requireUser("/employer");
  const res = await safely(() => employerSetStatus(getDb(), { employerUserId: user.id, applicationId, status }));
  revalidatePath("/employer");
  return res;
}

export async function askForIntro(input: { companyId: string; candidateId: string; message: string }): Promise<ActionResult> {
  const user = await requireUser("/employer");
  const res = await safely(() => requestIntro(getDb(), { employerUserId: user.id, ...input }), "Request sent. You'll see their name and email if they accept.");
  revalidatePath("/employer");
  return res;
}
