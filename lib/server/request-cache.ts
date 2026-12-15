/**
 * PLANNING-HUB-02E — per-request deduplication for stable reference reads.
 * React `cache()` scopes to one server render; safe for tenant-scoped data
 * when tenantId is part of the cache key (each call passes tenantId).
 */

import { cache } from "react";
import { getCurrentTenantContextById as loadCurrentTenantContextById } from "@/lib/tenants/context";
import { getPersonProfileByUserId as loadPersonProfileByUserId } from "@/lib/people/queries";

export const getCurrentTenantContextByIdCached = cache((tenantId: string) =>
  loadCurrentTenantContextById(tenantId),
);

export const getPersonProfileByUserIdCached = cache((userId: string, tenantId: string | null) =>
  tenantId ? loadPersonProfileByUserId(userId, tenantId) : Promise.resolve(null),
);

// Authenticated pages need identity first. Load scheduling services only for their callers.
export const getFacilitiesForTenantCached = cache(async (tenantId: string) => {
  const { getFacilitiesForTenant } = await import("@/lib/facilities/queries");
  return getFacilitiesForTenant(tenantId);
});

export const getTenantDressingRoomOccupancyPresetsCached = cache(async (tenantId: string) => {
  const { getTenantDressingRoomOccupancyPresets } = await import("@/lib/dressing-room-occupancy/tenant-preset-service");
  return getTenantDressingRoomOccupancyPresets(tenantId);
});

export const getTenantOperationalDurationPolicyCached = cache(async (tenantId: string) => {
  const { getTenantOperationalDurationPolicy } = await import("@/lib/operational/tenant-operational-duration-policy-service");
  return getTenantOperationalDurationPolicy(tenantId);
});

export const getTeamsListDataCached = cache(async (tenantId: string, selectedSeasonKey?: string) => {
  const { getTeamsListData } = await import("@/lib/teams/queries");
  return getTeamsListData(tenantId, selectedSeasonKey);
});

export const listWochenplanPlansCached = cache(async (tenantId: string) => {
  const { listWochenplanPlans } = await import("@/lib/wochenplan/plan-service");
  return listWochenplanPlans(tenantId);
});

export const listWeekplannerPlansCached = cache(async (tenantId: string, weekId: string) => {
  const { listWeekplannerPlans } = await import("@/lib/weekplanner/plan-service");
  return listWeekplannerPlans(tenantId, weekId);
});

export const getTenantMatchOperationalPolicyCached = cache(async (tenantId: string) => {
  const [policy, { operationalPolicyToMatchResolved }] = await Promise.all([
    getTenantOperationalDurationPolicyCached(tenantId),
    import("@/lib/match/tenant-operational-policy-service"),
  ]);
  return operationalPolicyToMatchResolved(policy);
});

/** Canonical tenant club crest for match/tournament presentation (Tenant.logoUrl → own Verein). */
export const getTenantClubCrestUrlCached = cache(async (tenantId: string) => {
  const { loadTenantOwnCanonicalClubCrestUrl, resolveTenantClubCrestUrl } =
    await import("@/lib/sporting-data/sce-club-visual-identity");
  const [tenant, ownCanonicalClubLogoUrl] = await Promise.all([
    getCurrentTenantContextByIdCached(tenantId),
    loadTenantOwnCanonicalClubCrestUrl(tenantId),
  ]);

  return resolveTenantClubCrestUrl({
    tenantLogoUrl: tenant?.logoUrl ?? null,
    ownCanonicalClubLogoUrl,
  });
});
