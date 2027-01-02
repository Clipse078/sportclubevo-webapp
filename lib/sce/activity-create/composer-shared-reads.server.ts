import "server-only";
import { prisma } from "@/lib/db/prisma";
import { createPlanningAuthorizationPolicy, permissionForDomain, type PlanningDomain } from "@/lib/planning/planning-authorization-policy";
import type { Session } from "next-auth";
import type { SceActivityCreateKind } from "@/lib/sce/activity-composer/types";
import { createComposerGovernanceReads } from "./composer-governance-reads.server";
import { getFacilitiesForTenant } from "@/lib/facilities/queries";
import { getTenantOperationalDurationPolicy } from "@/lib/operational/tenant-operational-duration-policy-service";

type EventDomain = Extract<PlanningDomain, "match" | "tournament">;

async function loadEventTeamRows(tenantId: string, userId: string, domain: EventDomain) {
  const ids = await createPlanningAuthorizationPolicy(prisma).getWritableTeamIds({ tenantId, userId }, domain);
  if (!ids.length) return [];
  return prisma.team.findMany({
    where: { tenantId, id: { in: ids }, isActive: true },
    select: { id: true, name: true, shortName: true, alternativeName: true, ageGroup: true, genderGroup: true },
    orderBy: { name: "asc" },
  });
}

function loadEventSeasons() {
  return prisma.season.findMany({
    orderBy: { startDate: "desc" },
    select: { id: true, key: true, name: true, isActive: true },
  });
}

/**
 * One lazy, tenant-bound snapshot for the composer bundle being assembled.
 * No persistent cache: standalone pages and subsequent
 * bundles always read again. Governance is available only for an explicitly
 * validated menu actor; no disabled composer starts a read.
 */
export function createComposerSharedReads(tenantId: string, actor?: { userId: string; session: Session }) {
  let facilities: ReturnType<typeof getFacilitiesForTenant> | undefined;
  let seasons: ReturnType<typeof loadEventSeasons> | undefined;
  const eventTeams = new Map<string, ReturnType<typeof loadEventTeamRows>>();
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
    eventTeamRows(requestedTenantId: string, requestedUserId: string, domain: EventDomain) {
      checkTenant(requestedTenantId);
      if (!actor) return undefined; // Standalone loaders retain independent live policy.
      if (requestedUserId !== actor.userId) throw new Error("Composer shared read actor mismatch");
      // This picker policy depends on the canonical permission key, not the
      // event type. Never share training scope or cache across menu requests.
      const key = permissionForDomain(domain);
      let rows = eventTeams.get(key);
      if (!rows) {
        rows = loadEventTeamRows(tenantId, actor.userId, domain);
        eventTeams.set(key, rows);
      }
      return rows;
    },
    eventSeasons(requestedTenantId: string) {
      checkTenant(requestedTenantId);
      return seasons ??= loadEventSeasons();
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
