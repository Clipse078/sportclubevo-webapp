import type { Prisma } from "@prisma/client";

/**
 * Historical rows may reference legacy/global unit and team definitions.
 * Keep that established visibility, but never trust a foreign tenant ID on a
 * relation simply because the assignment itself claims the caller's tenant.
 */
export function personAssignmentTenantWhere(tenantId: string) {
  if (!tenantId) throw new Error("Tenant required for person assignment.");
  return {
    tenantId,
    person: { tenantId },
    orgUnit: { OR: [{ tenantId }, { tenantId: null }] },
    OR: [
      { teamId: null },
      { team: { OR: [{ tenantId }, { tenantId: null }] } },
    ],
  } satisfies Prisma.PersonAssignmentWhereInput;
}

export function personMembershipTenantWhere(tenantId: string) {
  if (!tenantId) throw new Error("Tenant required for person membership.");
  return { tenantId, person: { tenantId } } satisfies Prisma.PersonMembershipWhereInput;
}
