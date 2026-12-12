"use server";
import { auth } from "@/auth";
import { recordInvitationReply } from "@/lib/calendar/invitation-reply";
import type { InvitationChoice } from "@/lib/calendar/invitation-choices";

export async function confirmInvitation(receipt:string, subject:string, choice:InvitationChoice, local:string) {
  const user = (await auth())?.user;
  if (!user?.id || !user.activeTenantId || user.isImpersonating) return false;
  return recordInvitationReply(user.activeTenantId,user.id,receipt,subject,choice,local);
}
