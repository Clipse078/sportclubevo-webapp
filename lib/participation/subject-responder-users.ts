/**
 * Deduplication of already-authorised responder User ids (self + guardians).
 * This pure helper does not authorize raw relationship rows. Server callers
 * must use the live scope in authorization.ts before collecting recipients.
 * Verified general guardian authority remains a separate release gate.
 */

export type SubjectPersonResponderFields = {
  userId: string | null;
  guardianRelationshipsAsChild: ReadonlyArray<{
    guardianPerson: { userId: string | null };
  }>;
};

export function collectUserIdsAuthorizedToRespondForSubjectPerson(
  person: SubjectPersonResponderFields,
): string[] {
  const userIds = new Set<string>();
  if (person.userId) {
    userIds.add(person.userId);
  }
  for (const link of person.guardianRelationshipsAsChild) {
    const guardianUserId = link.guardianPerson.userId;
    if (guardianUserId) {
      userIds.add(guardianUserId);
    }
  }
  return [...userIds];
}

export function isGuardianResponderUser(
  responderUserId: string,
  subjectSelfUserId: string | null,
): boolean {
  return responderUserId !== subjectSelfUserId;
}
