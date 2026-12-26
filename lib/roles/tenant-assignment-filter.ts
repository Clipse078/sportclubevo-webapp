/**
 * The tenant role picker and bulk sync must use the same set. A unit assignment
 * is managed separately. An orphaned scope flag is never a club-wide grant.
 * Leave archived and template assignments untouched during ordinary sync.
 */
export function clubWideAssignments(tenantId: string) {
  return {
    tenantId, orgUnitId: null, scopeMode: null,
    role: { scope: "TENANT" as const, tenantId, isTemplate: false, isArchived: false },
  };
}

export function tenantAssignmentFilter(tenantId: string, userId: string) {
  return { ...clubWideAssignments(tenantId), userId };
}
