import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { requireAnyPermission } from "@/lib/permissions/require-any-permission";
import { getRequestEffectivePermissions } from "@/lib/permissions/request-effective-permissions";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { PLANNING_ALLOCATIONS_VIEW_PERMISSIONS, PLANNING_ALLOCATIONS_MANAGE_PERMISSIONS } from "@/lib/permissions/planning-allocation-permissions";
import { getActiveTenant } from "@/lib/tenants/active-tenant";
import { resolveTrainingWeekWindow, TRAINING_DEFAULT_TIMEZONE } from "@/lib/training/date-range";
import {
  getTenantDressingRoomOccupancyPresetsCached,
  listWeekplannerPlansCached,
  listWochenplanPlansCached,
} from "@/lib/server/request-cache";

import { formatWeekRangeLabel } from "@/lib/weekplanner/date";
import SceActivityCreateMenu from "@/components/sce/activity-create/SceActivityCreateMenu";
import { PlanningActivitiesPageFrame } from "@/components/admin/planning/PlanningActivitiesPageFrame";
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

  const [session, tenantContext, resolvedSearchParams, { getWeekplannerWeekCached }] = await Promise.all([
    requireAnyPermission([...PLANNING_ALLOCATIONS_VIEW_PERMISSIONS]),
    getActiveTenant(),
    searchParams ?? Promise.resolve(undefined),
    // Overlap code loading only. Tenant reads still require successful authorization.
    import("@/lib/weekplanner/weekplanner-request-cache"),
  ]);
  const params = resolvedSearchParams ?? {};
  const userId = session.user?.effectiveUserId ?? session.user?.id;
  if (!tenantContext || !userId || tenantContext.id !== session.user?.activeTenantId) notFound();

  // Same request cache and effective identity as requireAnyPermission.
  // A stale sign-in snapshot must not re-enable management controls.
  const { platform, tenant } = await getRequestEffectivePermissions(userId, tenantContext.id);
  const allowed = (key: string) => platform.includes(key) || tenant.includes(key);

  perfTimer?.mark("auth-rbac-tenant");

  const canManageTrainings = allowed(PERMISSIONS.TRAININGS_MANAGE);
  const canManageEvents = allowed(PERMISSIONS.EVENTS_MANAGE);
  const canViewTrainings =
    canManageTrainings || allowed(PERMISSIONS.TRAININGS_VIEW);
  const canViewEvents =
    canManageEvents || allowed(PERMISSIONS.EVENTS_VIEW);
  const canManageAllocations = allowed(PERMISSIONS.PLANNING_ALLOCATIONS_MANAGE);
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

  const requestedPlanId = (urlState.plan ?? params.plan)?.trim();
  // Only speculate when the default week is certain. A variant needs one aggregation too.
  const standardWeekLoad = requestedPlanId ? null : getWeekplannerWeekCached(...weekCacheArgs, null);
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

  let viewedWochenplanPlanId = defaultWochenplanPlan?.id ?? null;
  let materializedWeekplannerPlan: WeekplannerPlanDto | null = null;

  if (requestedPlanId) {
    const wochenplanMatch = wochenplanPlans.find((plan) => plan.id === requestedPlanId);
    if (wochenplanMatch) {
      viewedWochenplanPlanId = wochenplanMatch.id;
      if (!wochenplanMatch.isDefault) {
        const linked = weekplannerPlans.find(plan=>plan.wochenplanPlanId===wochenplanMatch.id);
        if (!linked) {
          const tenantId=tenantContext.id, planId=wochenplanMatch.id, week=weekWindow.param;
          async function startWeek() {
            "use server";
            const current=await requireAnyPermission([...PLANNING_ALLOCATIONS_MANAGE_PERMISSIONS]);
            const club=await getActiveTenant();
            const actor=current.user?.effectiveUserId ?? current.user?.id;
            if (!actor || club?.id!==tenantId || current.user.activeTenantId!==tenantId || actor!==userId) notFound();
            const rights=await getRequestEffectivePermissions(actor,tenantId);
            if (!PLANNING_ALLOCATIONS_MANAGE_PERMISSIONS.some(key=>rights.tenant.includes(key)||rights.platform.includes(key))) notFound();
            const {materializeLinkedWeekplannerPlan}=await import("@/lib/wochenplan/plan-materialization");
            await materializeLinkedWeekplannerPlan(tenantId,week,planId,{createdByUserId:actor,syncDisplayName:false});
            redirect("/dashboard/planner/week?"+new URLSearchParams({week,plan:planId}));
          }
          return <section className="mx-auto grid max-w-xl gap-4 rounded-xl border p-5">
            <h1 className="text-xl font-semibold">{wochenplanMatch.name} · {rangeLabel}</h1>
            <p>Für diese Woche ist noch keine Variante angelegt.</p>
            {canManagePlans && <form action={startWeek}><button className="fca-button-primary">Wochenvariante anlegen</button></form>}
            <a className="sce-link-primary" href={"/dashboard/planner/week?week="+encodeURIComponent(week)}>Zum Standardplan</a>
          </section>;
        }
        materializedWeekplannerPlan = {...linked,name:wochenplanMatch.name};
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
  const weekLoad = standardWeekLoad ?? getWeekplannerWeekCached(...weekCacheArgs, weekplannerPlanIdForWeek);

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
          weekLoad={weekLoad}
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
