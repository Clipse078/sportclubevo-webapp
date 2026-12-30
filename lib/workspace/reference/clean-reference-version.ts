import type { Prisma } from "@prisma/client";

/** Private development references may only expose a positively clean exact
 * version of an active document in the same club. This is deliberately
 * independent of the tenant's ordinary Workspace delivery policy.
 */
export function cleanDevelopmentReferenceVersionWhere(tenantId: string) {
  return {
    tenantId,
    malwareScan: { is: { tenantId, state: "CLEAN" } },
    document: { is: { tenantId, status: "ACTIVE", archivedAt: null, trashedAt: null } },
  } satisfies Prisma.WorkspaceDocumentVersionWhereInput;
}

export type PrivateReferenceScanPolicy = { requireCleanScan?: true };
