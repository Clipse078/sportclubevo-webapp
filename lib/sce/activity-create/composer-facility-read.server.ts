import "server-only";
import { getFacilitiesForTenant } from "@/lib/facilities/queries";

/**
 * Share the identical tenant-scoped facility query within one composer bundle.
 * Start only on demand; never cache across requests or tenant identities.
 */
export function createComposerFacilityRead(tenantId: string): typeof getFacilitiesForTenant {
  let pending: ReturnType<typeof getFacilitiesForTenant> | undefined;
  return requestedTenantId => {
    if (requestedTenantId !== tenantId) throw new Error("COMPOSER_FACILITY_TENANT_MISMATCH");
    return pending ??= getFacilitiesForTenant(tenantId);
  };
}
