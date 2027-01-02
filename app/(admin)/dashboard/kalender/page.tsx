import { notFound, redirect } from "next/navigation";
import { auth } from "@/auth";
import { getActiveTenant } from "@/lib/tenants/active-tenant";
import { getRequestEffectivePermissions } from "@/lib/permissions/request-effective-permissions";
import PersonalKalenderWorkspace from "@/components/admin/kalender/PersonalKalenderWorkspace";
import { loadPersonalCalendarMonthBundle } from "@/lib/personal-agenda/load-personal-calendar-month-bundle";
import { resolveMatchcenterMonthWindow } from "@/lib/matchcenter/month-range";
import { parsePersonalKalenderUrlState } from "@/lib/personal-agenda/kalender-url";
import { buildPersonalKalenderHref } from "@/lib/personal-agenda/kalender-url";
import { buildLegacyTermineKalenderRedirectTarget } from "@/lib/personal-agenda/mein-programm-url";
import { PlanningActivitiesPageFrame } from "@/components/admin/planning/PlanningActivitiesPageFrame";
import { buildCalendarTimeLabelById } from "@/lib/personal-agenda/build-calendar-time-labels";

type PageProps = {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
};

const BASE = "/dashboard/kalender";

export default async function PersonalKalenderPage({ searchParams }: PageProps) {
  const session = await auth();
  if (!session?.user?.id) notFound();

  const tenantContext = await getActiveTenant();
  if (!tenantContext || session.user.activeTenantId !== tenantContext.id) notFound();
  const userId = session.user.effectiveUserId ?? session.user.id;

  const params = (await searchParams) ?? {};
  const now = new Date();
  const timeZone = tenantContext.timezone ?? "Europe/Zurich";
  const urlState = parsePersonalKalenderUrlState(params, now, timeZone);

  if (urlState.quelle === "termine") {
    redirect(buildLegacyTermineKalenderRedirectTarget(urlState.month, { quelle: "termine" }));
  }

  const { platform, tenant } = await getRequestEffectivePermissions(
    userId,
    tenantContext.id,
  );
  const permissionKeys = [...platform, ...tenant];

  const monthBundle = await loadPersonalCalendarMonthBundle({
    allowPartial: true,
    tenantId: tenantContext.id,
    userId,
    timeZone,
    now,
    monthParam: urlState.month,
    quelle: urlState.quelle,
    permissionKeys,
  });

  const currentMonth = resolveMatchcenterMonthWindow({ now, timeZone }).param;
  const todayHref = buildPersonalKalenderHref(BASE, { month: currentMonth }, urlState);
  const fmtCfg = { locale: tenantContext.locale ?? "de-CH", timezone: timeZone };
  const timeLabelById = buildCalendarTimeLabelById(monthBundle.items, fmtCfg);

  return (
    <PlanningActivitiesPageFrame
      breadcrumbLeaf="Kalender"
      title="Kalender"
      description="Persönliche Termine und Aufgaben-Fälligkeiten."
    >
      <PersonalKalenderWorkspace
        itemsByDayKey={monthBundle.itemsByDayKey}
        timeLabelById={timeLabelById}
        timeZone={timeZone}
        urlState={urlState}
        supported={monthBundle.supported}
        failedSources={monthBundle.failedSources}
        todayHref={todayHref}
        tenantDisplayNames={[tenantContext.name].filter(Boolean)}
      />
    </PlanningActivitiesPageFrame>
  );
}
