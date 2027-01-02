import "server-only";
import { getFacilitiesForTenant } from "@/lib/facilities/queries";
import { getTenantOperationalDurationPolicy } from "@/lib/operational/tenant-operational-duration-policy-service";

/**
 * One lazy, tenant-bound snapshot for the composer bundle being assembled.
 * No persistent cache or authorization data: standalone pages and subsequent
 * bundles always read again. A disabled composer never starts either read.
 */
export function createComposerSharedReads(tenantId: string) {
  let facilities: ReturnType<typeof getFacilitiesForTenant> | undefined;
  let durations: ReturnType<typeof getTenantOperationalDurationPolicy> | undefined;
  function checkTenant(requestedTenantId: string) {
    if (!tenantId || requestedTenantId !== tenantId) {
      throw new Error("Composer shared read tenant mismatch");
    }
  }
  return {
    facilities(requestedTenantId: string) {
      checkTenant(requestedTenantId);
      return facilities ??= getFacilitiesForTenant(tenantId);
    },
    durations(requestedTenantId: string) {
      checkTenant(requestedTenantId);
      return durations ??= getTenantOperationalDurationPolicy(tenantId);
    },
  };
}
export type ComposerSharedReads = ReturnType<typeof createComposerSharedReads>;
