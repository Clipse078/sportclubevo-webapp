import {
  loadActiveSubjectResponderContexts,
  type ActiveSubjectResponderContext,
} from "@/lib/participation/authorization";
import { isGuardianResponderUser } from "@/lib/participation/subject-responder-users";

export type SubjectPersonNotificationContext = ActiveSubjectResponderContext;

/** Requirements reuse the live participation identity and safeguarding scope.
 * Never derive recipients from unfiltered guardian relationship rows.
 */
export async function loadSubjectPersonNotificationContexts(
  tenantId: string,
  subjectPersonIds: string[],
): Promise<Map<string, SubjectPersonNotificationContext>> {
  return loadActiveSubjectResponderContexts(tenantId, subjectPersonIds);
}

export function resolveNotificationUserIdsForSubject(
  context: SubjectPersonNotificationContext,
): string[] {
  const userIds = new Set<string>();
  if (context.selfUserId) userIds.add(context.selfUserId);
  for (const guardianUserId of context.guardianUserIds) {
    userIds.add(guardianUserId);
  }
  return [...userIds];
}

export function isGuardianNotificationRecipient(
  recipientUserId: string,
  context: SubjectPersonNotificationContext,
): boolean {
  return isGuardianResponderUser(recipientUserId, context.selfUserId);
}
