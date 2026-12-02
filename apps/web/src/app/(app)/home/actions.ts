"use server";
import { revalidatePath } from "next/cache";
import { markNotificationsRead, updateMessage } from "@referorg/db";
import { getDb } from "@/lib/server/db";
import { requireUser } from "@/lib/server/auth";
import { safely } from "@/lib/server/action";

export async function clearNotifications() {
  const user = await requireUser("/home");
  await markNotificationsRead(getDb(), user.id);
  revalidatePath("/home");
}

export async function followUpAction(messageId: string, action: "replied" | "followed_up" | "stop") {
  const user = await requireUser("/home");
  const res = await safely(() => updateMessage(getDb(), user.id, messageId, action));
  revalidatePath("/home");
  return res;
}
