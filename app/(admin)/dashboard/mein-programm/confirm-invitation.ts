"use server";
import { requireOwnAccountMembership } from "@/lib/auth/require-own-account-membership";
import { recordInvitationReply } from "@/lib/calendar/invitation-reply";
import { ParticipationUnauthorizedError, ParticipationTenantMismatchError, ParticipationEventNotFoundError, ParticipationValidationError } from "@/lib/participation/errors";
import { AttendanceEventNotFoundError, AttendanceTenantMismatchError, AttendanceValidationError } from "@/lib/attendance/errors";
import type { InvitationChoice } from "@/lib/calendar/invitation-choices";

export async function confirmInvitation(receipt:string, subject:string, choice:InvitationChoice, local:string) {
  const own = await requireOwnAccountMembership();
  if (!own.ok) return false;
  const { scope } = own;
  try {
    return await recordInvitationReply(scope.tenantId,scope.userId,receipt,subject,choice,local,scope);
  } catch (error) {
    if (error instanceof ParticipationUnauthorizedError || error instanceof ParticipationTenantMismatchError ||
        error instanceof ParticipationEventNotFoundError || error instanceof ParticipationValidationError ||
        error instanceof AttendanceEventNotFoundError || error instanceof AttendanceTenantMismatchError ||
        error instanceof AttendanceValidationError) return false;
    throw error;
  }
}
