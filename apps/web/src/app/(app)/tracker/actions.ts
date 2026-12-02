"use server";
import { revalidatePath } from "next/cache";
import { updateApplicationStatus, type TrackedStatus } from "@referorg/db";
import { getDb } from "@/lib/server/db";
import { requireUser } from "@/lib/server/auth";
import { safely } from "@/lib/server/action";

export async function setApplicationStatus(applicationId: string, status: TrackedStatus) {
  const user = await requireUser("/tracker");
  const res = await safely(() => updateApplicationStatus(getDb(), user.id, applicationId, status));
  revalidatePath("/tracker");
  return res;
}
