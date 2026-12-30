"use server";
import { getNotificationRecipientContext } from "@/lib/notifications/server-context";
import { setNotificationTaskFollowing } from "@/lib/notifications/task-notice-follow";
import { revalidatePath } from "next/cache";

export async function setNotificationTaskFollowingAction(notificationId: string, following: boolean):
  Promise<{ ok: true; taskId: string; isFollowing: boolean } | { ok: false }> {
  if (typeof notificationId !== "string" || !notificationId || typeof following !== "boolean") return { ok: false };
  const ctx = await getNotificationRecipientContext();
  if (!ctx) return { ok: false };
  try {
    const state = await setNotificationTaskFollowing(ctx.tenantId, ctx.userId, notificationId, following);
    revalidatePath("/dashboard/notifications");
    revalidatePath("/dashboard/aufgaben/" + encodeURIComponent(state.taskId));
    return { ok: true, ...state };
  } catch {
    return { ok: false };
  }
}
