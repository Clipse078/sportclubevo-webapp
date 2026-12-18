import { planOverrideKey } from "@/lib/weekplanner/plan-override-key";
import { getFacilitiesForTenantCached } from "@/lib/server/request-cache";
import type { WeekplannerWeek } from "@/lib/weekplanner/types";
import type { TenantDressingRoomOccupancyPresets } from "@/lib/dressing-room-occupancy/types";
import { buildFacilityGroupsByAllocationGroupFromFacilities } from "@/lib/planning-hub/facility-groups";
import WeekPlannerWorkspace from "./WeekPlannerWorkspace";
import PlannerWeekContentReveal from "./PlannerWeekContentReveal";
import type { WeekplannerOverrideRow } from "./WeekplannerAllocationOverrideEditor";
import type { WeekplannerPlanDto } from "@/lib/weekplanner/plan-types";
import type { PlanningHubUrlState } from "@/lib/planning-hub/planner-url";
import type { TrainingWeekWindow } from "@/lib/training/date-range";
import {
  createPlannerServerTimer,
  isPlannerPerfTimingEnabled,
  logPlannerServerTiming,
} from "@/lib/planning-hub/planner-server-timing";

export type PlannerWeekDataSectionProps = {
  tenantId: string;
  weekWindow: TrainingWeekWindow;
  weekLoad: Promise<WeekplannerWeek>;
  dressingPresetsLoad: Promise<TenantDressingRoomOccupancyPresets> | null;
  locale: string;
  timezone: string;
  activePlan: WeekplannerPlanDto | null;
  canManagePlans: boolean;
  canManageTrainings: boolean;
  canManageEvents: boolean;
  canViewTrainings: boolean;
  canViewEvents: boolean;
  canManageAllocations: boolean;
  urlState: PlanningHubUrlState;
  plans: WeekplannerPlanDto[];
  needsEagerFacilityGroups: boolean;
  tenantClubName?: string | null;
  tenantLogoUrl?: string | null;
};

export default async function PlannerWeekDataSection({
  tenantId,
  weekWindow,
  weekLoad,
  dressingPresetsLoad,
  locale,
  timezone,
  activePlan,
  canManagePlans,
  canManageTrainings,
  canManageEvents,
  canViewTrainings,
  canViewEvents,
  canManageAllocations,
  urlState,
  plans,
  needsEagerFacilityGroups,
  tenantClubName = null,
  tenantLogoUrl = null,
}: PlannerWeekDataSectionProps) {
  const perfTimer = isPlannerPerfTimingEnabled() ? createPlannerServerTimer() : null;

  // Start independent reads together. The default board needs no override editor.
  const [week, dressingRoomOccupancyPresets, facilities, overridesByKey] = await Promise.all([
    weekLoad,
    dressingPresetsLoad ?? undefined,
    needsEagerFacilityGroups ? getFacilitiesForTenantCached(tenantId) : null,
    needsEagerFacilityGroups && canManagePlans && activePlan
      ? buildOverridesByKey(tenantId, activePlan.id)
      : null,
  ]);
  perfTimer?.mark("week-and-resource-reads");

  const facilityGroupsByAllocationGroup =
    needsEagerFacilityGroups && facilities
      ? buildFacilityGroupsByAllocationGroupFromFacilities(facilities)
      : null;
  perfTimer?.mark(
    facilityGroupsByAllocationGroup ? "facility-groups-eager" : "facility-groups-deferred",
  );

  const overrideEditing =
    canManagePlans && activePlan && facilityGroupsByAllocationGroup && overridesByKey
      ? {
          planId: activePlan.id,
          planName: activePlan.name,
          overridesByKey,
          facilityGroupsByAllocationGroup,
        }
      : undefined;

  const canonicalEditing = canManagePlans
    ? {
        canManageTrainings,
        canManageEvents,
        canViewTrainings,
        canViewEvents,
        canManageAllocations,
        ...(facilityGroupsByAllocationGroup ? { facilityGroupsByAllocationGroup } : {}),
      }
    : undefined;

  if (perfTimer) {
    logPlannerServerTiming(perfTimer.finish());
  }

  return (
    <PlannerWeekContentReveal>
      <WeekPlannerWorkspace
        dayFirst
        week={week}
        locale={locale}
        timezone={timezone}
        tenantClubName={tenantClubName}
        tenantLogoUrl={tenantLogoUrl}
        plans={plans}
        activePlanId={activePlan?.id ?? null}
        overrideEditing={overrideEditing}
        canonicalEditing={canonicalEditing}
        urlState={{ ...urlState, week: weekWindow.param }}
        resourceTimelineCatalog={facilityGroupsByAllocationGroup ?? undefined}
        dressingRoomOccupancyPresets={dressingRoomOccupancyPresets}
      />
    </PlannerWeekContentReveal>
  );
}

async function buildOverridesByKey(
  tenantId: string,
  planId: string,
): Promise<Record<string, WeekplannerOverrideRow[]>> {
  const { listWeekplannerPlanAllocations } = await import("@/lib/weekplanner/plan-service");
  const allocations = await listWeekplannerPlanAllocations(tenantId, planId);
  const byKey: Record<string, WeekplannerOverrideRow[]> = {};

  for (const allocation of allocations) {
    const key = planOverrideKey(
      allocation.activityType,
      allocation.activityId,
      allocation.allocationGroup,
      allocation.participantId,
    );
    const list = byKey[key] ?? [];
    list.push({
      id: allocation.id,
      facilityResourceId: allocation.facilityResourceId,
      facilityResourceName: allocation.facilityResourceName,
      facilityResourceCode: allocation.facilityResourceCode,
      occupancyBeforeMinutes: allocation.occupancyBeforeMinutes,
      occupancyAfterMinutes: allocation.occupancyAfterMinutes,
    });
    byKey[key] = list;
  }

  return byKey;
}
