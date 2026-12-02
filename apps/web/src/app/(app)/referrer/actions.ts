"use server";
import { revalidatePath } from "next/cache";
import { referrerRespond } from "@referorg/db";
import { getDb } from "@/lib/server/db";
import { requireUser } from "@/lib/server/auth";
import { safely } from "@/lib/server/action";

export async function respond(requestId: string, action: "accept" | "decline" | "submit") {
  const user = await requireUser("/referrer");
  const res = await safely(() => referrerRespond(getDb(), { referrerUserId: user.id, requestId, action }));
  revalidatePath("/referrer");
  return res;
}
