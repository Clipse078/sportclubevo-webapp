import { Suspense } from "react";
import { notFound } from "next/navigation";
import { requireAnyPermission } from "@/lib/permissions/require-any-permission";
import { hasPermission } from "@/lib/permissions/has-permission";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { PLANNING_ALLOCATIONS_VIEW_PERMISSIONS } from "@/lib/permissions/planning-allocation-permissions";
import { getActiveTenant } from "@/lib/tenants/active-tenant";
import { resolveTrainingWeekWindow, TRAINING_DEFAULT_TIMEZONE } from "@/lib/training/date-range";
import {
  getTenantDressingRoomOccupancyPresetsCached,
  listWeekplannerPlansCached,
  listWochenplanPlansCached,
} from "@/lib/server/request-cache";
import { getWeekplannerWeekCached } from "@/lib/weekplanner/weekplanner-request-cache";

import { formatWeekRangeLabel } from "@/lib/weekplanner/date";
import SceActivityCreateMenu from "@/components/sce/activity-create/SceActivityCreateMenu";
import { PlanningActivitiesPageFrame, SceWorkspaceChrome } from "@/components/admin/planning/PlanningActivitiesPageFrame";
import PlannerWeekStreamingRoot from "@/components/admin/planner/PlannerWeekChromeBridge";
import PlannerWeekDataSection from "@/components/admin/planner/PlannerWeekDataSection";
import PlanningHubLoadingShell from "@/components/admin/planning-hub/loading/PlanningHubLoadingShell";
import {
  isPlanningHubResourceTimelinePerspective,
  parsePlanningHubUrlState,
} from "@/lib/planning-hub/planner-url";
import {
  createPlannerServerTimer,
  isPlannerPerfTimingEnabled,
  logPlannerServerTiming,
} from "@/lib/planning-hub/planner-server-timing";
import type { WeekplannerPlanDto } from "@/lib/weekplanner/plan-types";
import { getTenantClubCrestUrlCached } from "@/lib/server/request-cache";
import type { buildSceActivityCreateMenuProps as buildMenu } from "@/lib/sce/activity-create/build-activity-create-menu-props.server";

// The day board can stream while the permitted creation forms load.
async function PlannerCreateAction(args: Parameters<typeof buildMenu>[0]) {
  const { buildSceActivityCreateMenuProps } = await import("@/lib/sce/activity-create/build-activity-create-menu-props.server");
  const activityCreateMenuProps = await buildSceActivityCreateMenuProps(args);
  return (
    <SceActivityCreateMenu
      {...activityCreateMenuProps}
      trainingComposer={activityCreateMenuProps?.trainingComposer ?? null}
      triggerLabel="Aktivität"
      reconcilePlanningHub
    />
  );
}
import { resolveSceActivityCreatePermissionsFromFlags } from "@/lib/sce/activity-create/activity-create-permissions";

type PlannerWeekPageProps = {
  searchParams?: Promise<{
    week?: string;
    plan?: string;
    ansicht?: string;
    typ?: string;
    team?: string;
    facility?: string;
    konflikte?: string;
    ressource?: string;
    day?: string;
    zeit?: string;
  }>;
};

export default async function PlannerWeekPageRoute({
  searchParams,
}: PlannerWeekPageProps) {
  const perfTimer = isPlannerPerfTimingEnabled() ? createPlannerServerTimer() : null;

  const [session, tenantContext, resolvedSearchParams] = await Promise.all([
    requireAnyPermission([...PLANNING_ALLOCATIONS_VIEW_PERMISSIONS]),
    getActiveTenant(),
    searchParams ?? Promise.resolve(undefined),
  ]);
  const params = resolvedSearchParams ?? {};
  if (!tenantContext) notFound();

  perfTimer?.mark("auth-rbac-tenant");

  const canManageTrainings = hasPermission(session, PERMISSIONS.TRAININGS_MANAGE);
  const canManageEvents = hasPermission(session, PERMISSIONS.EVENTS_MANAGE);
  const canViewTrainings =
    canManageTrainings || hasPermission(session, PERMISSIONS.TRAININGS_VIEW);
  const canViewEvents =
    canManageEvents || hasPermission(session, PERMISSIONS.EVENTS_VIEW);
  const canManageAllocations = hasPermission(session, PERMISSIONS.PLANNING_ALLOCATIONS_MANAGE);
  const canCreateTraining = canManageTrainings;
  const canManagePlans = canManageTrainings || canManageEvents || canManageAllocations;

  const timezone = tenantContext.timezone ?? TRAINING_DEFAULT_TIMEZONE;
  const urlState = parsePlanningHubUrlState(params);

  const now = new Date();
  const weekWindow = resolveTrainingWeekWindow({
    weekParam: urlState.week ?? params.week,
    now,
    timeZone: timezone,
  });
  const todayParam = resolveTrainingWeekWindow({ now, timeZone: timezone }).param;
  const rangeLabel = formatWeekRangeLabel(weekWindow.days);

  const weekDaysKey = weekWindow.days.join(",");
  const weekCacheArgs = [
    tenantContext.id,
    weekWindow.param,
    weekDaysKey,
    weekWindow.from.getTime(),
    weekWindow.to.getTime(),
    weekWindow.previousParam,
    weekWindow.nextParam,
  ] as const;

  // Overlap Standardplan week aggregation with plan metadata (default navigation path).
  const standardWeekLoad = getWeekplannerWeekCached(
    ...weekCacheArgs,
    null,
  );
  const dressingPresetsLoad = canManagePlans
    ? getTenantDressingRoomOccupancyPresetsCached(tenantContext.id)
    : null;

  const [wochenplanPlans, weekplannerPlans, tenantClubCrestUrl] = await Promise.all([
    listWochenplanPlansCached(tenantContext.id),
    listWeekplannerPlansCached(tenantContext.id, weekWindow.param),
    getTenantClubCrestUrlCached(tenantContext.id),
  ]);
  perfTimer?.mark("plans");

  const defaultWochenplanPlan =
    wochenplanPlans.find((plan) => plan.isDefault) ?? wochenplanPlans[0] ?? null;
  const requestedPlanId = (urlState.plan ?? params.plan)?.trim();

  let viewedWochenplanPlanId = defaultWochenplanPlan?.id ?? null;
  let materializedWeekplannerPlan: WeekplannerPlanDto | null = null;

  if (requestedPlanId) {
    const wochenplanMatch = wochenplanPlans.find((plan) => plan.id === requestedPlanId);
    if (wochenplanMatch) {
      viewedWochenplanPlanId = wochenplanMatch.id;
      if (!wochenplanMatch.isDefault) {
        const { materializeLinkedWeekplannerPlan } = await import("@/lib/wochenplan/plan-materialization");
        const materialized = await materializeLinkedWeekplannerPlan(
          tenantContext.id,
          weekWindow.param,
          wochenplanMatch.id,
          { createdByUserId: session.user?.id ?? null },
        );
        materializedWeekplannerPlan = materialized.weekplannerPlan;
      }
    } else {
      const legacyPlan = weekplannerPlans.find((plan) => plan.id === requestedPlanId) ?? null;
      if (legacyPlan) {
        materializedWeekplannerPlan = legacyPlan;
        viewedWochenplanPlanId =
          legacyPlan.wochenplanPlanId ?? defaultWochenplanPlan?.id ?? null;
      }
    }
  }

  const plans =
    materializedWeekplannerPlan &&
    !weekplannerPlans.some((plan) => plan.id === materializedWeekplannerPlan!.id)
      ? [...weekplannerPlans, materializedWeekplannerPlan]
      : weekplannerPlans;

  const activePlan = materializedWeekplannerPlan;
  const weekplannerPlanIdForWeek = activePlan?.id ?? null;
  if (weekplannerPlanIdForWeek) {
    void getWeekplannerWeekCached(...weekCacheArgs, weekplannerPlanIdForWeek);
  }

  perfTimer?.mark("plan-resolution");

  const needsEagerFacilityGroups =
    isPlanningHubResourceTimelinePerspective(urlState.perspective) ||
    (canManagePlans && Boolean(activePlan)) ||
    (canManageAllocations && !canManageTrainings && !canManageEvents);

  const resolvedUrlState = {
    ...urlState,
    week: weekWindow.param,
    plan: requestedPlanId ?? urlState.plan,
    day: urlState.day,
  };

  if (perfTimer) {
    logPlannerServerTiming(perfTimer.finish());
  }

  const userId = session.user?.effectiveUserId ?? session.user?.id;


  const createPermissions = resolveSceActivityCreatePermissionsFromFlags({
    canManageTrainings: canCreateTraining,
    canManageEvents,
  });

  const menuArgs =
    userId &&
    (createPermissions.training ||
      createPermissions.match ||
      createPermissions.tournament ||
      createPermissions.veranstaltung)
      ? {
          tenantId: tenantContext.id,
          userId,
          timeZone: timezone,
          tenantClubName: tenantContext.name,
          tenantLogoUrl: tenantClubCrestUrl,
          permissions: createPermissions,
          plannerUrlState: resolvedUrlState,
          reconcilePlanningHub: true,
        }
      : null;

  return (
    <PlanningActivitiesPageFrame
      compactHeader
      fullWidth
      widthMode="operational"
      breadcrumbLeaf="Wochenplaner"
      title="Wochenplaner"

      primaryAction={
        menuArgs ? (
          <Suspense fallback={<span aria-hidden className="inline-block h-10 w-32 animate-pulse rounded-xl bg-[#eee3d6] motion-reduce:animate-none" />}>
            <PlannerCreateAction {...menuArgs} />
          </Suspense>
        ) : undefined
      }
      shellClassName="flex min-h-0 flex-col lg:flex-1"
      className="flex min-h-0 flex-1 flex-col"
      contentClassName="flex min-h-0 flex-1 flex-col"
    >
    <PlannerWeekStreamingRoot
      hidePlanningPageHeader
      weekNav={{
        param: weekWindow.param,
        previousParam: weekWindow.previousParam,
        nextParam: weekWindow.nextParam,
        rangeLabel,
      }}
      urlState={resolvedUrlState}
      todayParam={todayParam}
      wochenplanPlans={wochenplanPlans}
      plans={plans}
      viewedWochenplanPlanId={viewedWochenplanPlanId}
      selectedPlanParam={requestedPlanId ?? defaultWochenplanPlan?.id ?? null}
      materializedWeekplannerPlanId={activePlan?.id ?? null}
      canManagePlans={canManagePlans}
    >
      <Suspense
        fallback={
          <PlanningHubLoadingShell />
        }
      >
        <PlannerWeekDataSection
          tenantId={tenantContext.id}
          weekWindow={weekWindow}
          weekDaysKey={weekDaysKey}
          weekplannerPlanIdForWeek={weekplannerPlanIdForWeek}
          standardWeekLoad={standardWeekLoad}
          dressingPresetsLoad={dressingPresetsLoad}
          locale={tenantContext.locale ?? "de-CH"}
          timezone={timezone}
          tenantClubName={tenantContext.name}
          tenantLogoUrl={tenantClubCrestUrl}
          activePlan={activePlan}
          canManagePlans={canManagePlans}
          canManageTrainings={canManageTrainings}
          canManageEvents={canManageEvents}
          canViewTrainings={canViewTrainings}
          canViewEvents={canViewEvents}
          canManageAllocations={canManageAllocations}
          urlState={resolvedUrlState}
          plans={plans}
          needsEagerFacilityGroups={needsEagerFacilityGroups}
        />
      </Suspense>
    </PlannerWeekStreamingRoot>
    </PlanningActivitiesPageFrame>
  );
}
