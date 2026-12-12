/**
 * PLANNING-HUB-02E — per-request deduplication for stable reference reads.
 * React `cache()` scopes to one server render; safe for tenant-scoped data
 * when tenantId is part of the cache key (each call passes tenantId).
 */

import { cache } from "react";
import { getFacilitiesForTenant as loadFacilitiesForTenant } from "@/lib/facilities/queries";
import { getTenantDressingRoomOccupancyPresets as loadTenantDressingRoomOccupancyPresets } from "@/lib/dressing-room-occupancy/tenant-preset-service";
import { operationalPolicyToMatchResolved } from "@/lib/match/tenant-operational-policy-service";
import { getTenantOperationalDurationPolicy as loadTenantOperationalDurationPolicy } from "@/lib/operational/tenant-operational-duration-policy-service";
import { getCurrentTenantContextById as loadCurrentTenantContextById } from "@/lib/tenants/context";
import {
  loadTenantOwnCanonicalClubCrestUrl,
  resolveTenantClubCrestUrl,
} from "@/lib/sporting-data/sce-club-visual-identity";
import { getTeamsListData as loadTeamsListData } from "@/lib/teams/queries";
import { getPersonProfileByUserId as loadPersonProfileByUserId } from "@/lib/people/queries";
import { listWochenplanPlans as loadWochenplanPlans } from "@/lib/wochenplan/plan-service";
import { listWeekplannerPlans as loadWeekplannerPlans } from "@/lib/weekplanner/plan-service";
export const getFacilitiesForTenantCached = cache((tenantId: string) =>
  loadFacilitiesForTenant(tenantId),
);

export const getTenantDressingRoomOccupancyPresetsCached = cache((tenantId: string) =>
  loadTenantDressingRoomOccupancyPresets(tenantId),
);

export const getTenantOperationalDurationPolicyCached = cache((tenantId: string) =>
  loadTenantOperationalDurationPolicy(tenantId),
);

export const getTenantMatchOperationalPolicyCached = cache(async (tenantId: string) => {
  const policy = await getTenantOperationalDurationPolicyCached(tenantId);
  return operationalPolicyToMatchResolved(policy);
});

export const getCurrentTenantContextByIdCached = cache((tenantId: string) =>
  loadCurrentTenantContextById(tenantId),
);

/** Canonical tenant club crest for match/tournament presentation (Tenant.logoUrl → own Verein). */
export const getTenantClubCrestUrlCached = cache(async (tenantId: string) => {
  const [tenant, ownCanonicalClubLogoUrl] = await Promise.all([
    getCurrentTenantContextByIdCached(tenantId),
    loadTenantOwnCanonicalClubCrestUrl(tenantId),
  ]);

  return resolveTenantClubCrestUrl({
    tenantLogoUrl: tenant?.logoUrl ?? null,
    ownCanonicalClubLogoUrl,
  });
});

export const getTeamsListDataCached = cache(
  (tenantId: string, selectedSeasonKey?: string) =>
    loadTeamsListData(tenantId, selectedSeasonKey),
);

export const getPersonProfileByUserIdCached = cache((userId: string, tenantId: string | null) =>
  tenantId ? loadPersonProfileByUserId(userId, tenantId) : Promise.resolve(null),
);

export const listWochenplanPlansCached = cache((tenantId: string) =>
  loadWochenplanPlans(tenantId),
);

export const listWeekplannerPlansCached = cache((tenantId: string, weekId: string) =>
  loadWeekplannerPlans(tenantId, weekId),
);

