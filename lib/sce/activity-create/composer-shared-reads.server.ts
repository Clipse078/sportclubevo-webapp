import "server-only";
import type { Session } from "next-auth";
import type { SceActivityCreateKind } from "@/lib/sce/activity-composer/types";
import { createComposerGovernanceReads } from "./composer-governance-reads.server";
import { getFacilitiesForTenant } from "@/lib/facilities/queries";
import { getTenantOperationalDurationPolicy } from "@/lib/operational/tenant-operational-duration-policy-service";

/**
 * One lazy, tenant-bound snapshot for the composer bundle being assembled.
 * No persistent cache: standalone pages and subsequent
 * bundles always read again. Governance is available only for an explicitly
 * validated menu actor; no disabled composer starts a read.
 */
export function createComposerSharedReads(tenantId: string, actor?: { userId: string; session: Session }) {
  let facilities: ReturnType<typeof getFacilitiesForTenant> | undefined;
  let durations: ReturnType<typeof getTenantOperationalDurationPolicy> | undefined;
  function checkTenant(requestedTenantId: string) {
    if (!tenantId || requestedTenantId !== tenantId) {
      throw new Error("Composer shared read tenant mismatch");
    }
  }
  const governance = actor ? createComposerGovernanceReads(tenantId, actor.userId, actor.session) : undefined;
  return {
    governance(requestedTenantId: string, activityType: SceActivityCreateKind) {
      checkTenant(requestedTenantId);
      return governance?.(activityType);
    },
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
