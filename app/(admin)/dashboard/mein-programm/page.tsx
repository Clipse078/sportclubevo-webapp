import { invitationContext } from "@/lib/calendar/invitation-reply";
import { InvitationReply } from "@/components/ui/calendar/InvitationReply";
import { AddToCalendar } from "@/components/ui/calendar/AddToCalendar";
import { buildClubIdentity } from "@/lib/sporting-activity-design/club-identity";
import { withTaskReturnTo } from "@/lib/tasks/task-navigation";
import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { auth } from "@/auth";
import { OwnTeamBudgetOverview } from "@/components/admin/finance/OwnTeamBudgetOverview";
import { ownTeamBudgetActor } from "@/lib/finance/budget/own-team-budget";
import { ownTeamBudgetScope } from "@/lib/finance/budget/own-team-budget-authority";
import { loadOwnTeamBudget } from "@/lib/finance/budget/season-funding-attribution-server";
import { getActiveTenant } from "@/lib/tenants/active-tenant";
import { getRequestEffectivePermissions } from "@/lib/permissions/request-effective-permissions";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { PageShell } from "@/components/ui/page";
import { SceWorkspaceChrome } from "@/components/sce/workspace/SceWorkspaceChrome";
import ProgrammeViewSwitcher from "@/components/programme/ProgrammeViewSwitcher";
import PersonalProgrammeFilterBar from "@/components/admin/mein-programm/PersonalProgrammeFilterBar";
import PersonalProgrammeListeView from "@/components/admin/mein-programm/PersonalProgrammeListeView";
import PersonalKalenderWorkspace from "@/components/admin/kalender/PersonalKalenderWorkspace";
import SceActivityCreateMenu from "@/components/sce/activity-create/SceActivityCreateMenu";
import { buildSceActivityCreateMenuProps } from "@/lib/sce/activity-create/build-activity-create-menu-props.server";
import { resolveSceActivityCreatePermissionsFromFlags } from "@/lib/sce/activity-create/activity-create-permissions";
import { getTenantClubCrestUrlCached } from "@/lib/server/request-cache";
import { prisma } from "@/lib/db/prisma";
import { loadPersonalProgramme } from "@/lib/personal-agenda/load-personal-programme";
import { resolveMeinProgrammListeRange } from "@/lib/personal-agenda/programme-range";
import {
  buildMeinProgrammHref,
  parseMeinProgrammUrlState,
  type MeinProgrammUrlState,
} from "@/lib/personal-agenda/mein-programm-url";
import {
  filterPersonalProgrammeItems,
  filtersFromMeinProgrammUrlState,
  personalProgrammeFiltersActive,
} from "@/lib/personal-agenda/filter-personal-programme-items";
import { loadPersonalCalendarMonthBundle } from "@/lib/personal-agenda/load-personal-calendar-month-bundle";
import { buildCalendarTimeLabelById } from "@/lib/personal-agenda/build-calendar-time-labels";
import {
  filterNormalizedCalendarItemsForProgrammeFilters,
  recordFromFilteredCalendarItems,
} from "@/lib/personal-agenda/filter-normalized-calendar-items";
import { resolveMatchcenterMonthWindow } from "@/lib/matchcenter/month-range";
import type { PersonalKalenderUrlState } from "@/lib/personal-agenda/kalender-url";

type PageProps = {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
};

export default async function MeinProgrammPage({ searchParams }: PageProps) {
  const session = await auth();
  if (!session?.user?.id) notFound();

  const tenantContext = await getActiveTenant();
  if (!tenantContext || session.user.activeTenantId !== tenantContext.id) notFound();
  const userId = session.user.effectiveUserId ?? session.user.id;

  const params = (await searchParams) ?? {};
  if (typeof params.antwort === "string" && typeof params.einladung === "string") {
    const user = session.user;
    const context = user.activeTenantId && !user.isImpersonating
      ? await invitationContext(user.activeTenantId,user.id,params.einladung) : null;
    return <InvitationReply key={params.einladung + params.antwort} receipt={params.einladung} initial={params.antwort} view={context?.view ?? null} />;
  }
  const now = new Date();
  const timeZone = tenantContext.timezone ?? "Europe/Zurich";
  const locale = tenantContext.locale ?? "de-CH";
  const urlState = parseMeinProgrammUrlState(params);

  const { platform, tenant } = await getRequestEffectivePermissions(
    userId,
    tenantContext.id,
  );
  const permissionKeys = [...platform, ...tenant];
  const budgetActor = tenant.includes(PERMISSIONS.TEAMS_BUDGET_VIEW) ? ownTeamBudgetActor(session.user) : null;
  const budgetScope = budgetActor ? await ownTeamBudgetScope(prisma, budgetActor) : null;
  const budgetSelected = typeof params.teambudget === "string" ? params.teambudget : null;
  const budgetSnapshot = budgetActor && budgetSelected && budgetScope?.options.some(option => option.id === budgetSelected)
    ? await loadOwnTeamBudget(prisma, budgetActor, budgetSelected) : null;

  const filters = filtersFromMeinProgrammUrlState(urlState);
  const filtersActive = personalProgrammeFiltersActive(filters);

  const calendar = urlState.view === "kalender";
  const tasksOnly = calendar && urlState.quelle === "aufgaben";
  const calendarMonthParam = calendar
    ? resolveMatchcenterMonthWindow({ now, timeZone, monthParam: urlState.month }).param
    : undefined;

  // Both loaders resolve personal team scope. Only load the active window.
  // A tasks-only month intentionally supplies no team options.
  const monthBundle = calendar && calendarMonthParam
    ? await loadPersonalCalendarMonthBundle({
        allowPartial: true,
        tenantId: tenantContext.id,
        userId,
        timeZone,
        now,
        monthParam: calendarMonthParam,
        quelle: urlState.quelle,
        permissionKeys,
      })
    : null;
  const listeRange = calendar ? null : resolveMeinProgrammListeRange({ timeZone, now });
  const programmeLoaded = listeRange
    ? await loadPersonalProgramme({
        tenantId: tenantContext.id,
        userId,
        timeZone,
        now,
        from: listeRange.rangeStart,
        to: listeRange.rangeEnd,
        permissionKeys,
      })
    : null;
  const teamIds = monthBundle?.programmeLoad.teamIds ?? programmeLoaded?.teamIds ?? [];
  const filteredItems = programmeLoaded ? filterPersonalProgrammeItems(programmeLoaded.items, filters) : [];
  const fmtCfg = { locale, timezone: timeZone };

  const teams =
    teamIds.length > 0
      ? await prisma.team.findMany({
          where: { tenantId: tenantContext.id, id: { in: teamIds } },
          select: { id: true, name: true, shortName: true },
          orderBy: { name: "asc" },
        })
      : [];

  const teamLabels = Object.fromEntries(
    teams.map((t) => [t.id, t.shortName?.trim() || t.name]),
  );

  let calendarSection: ReactNode = null;
  let calendarCrest: string | null = null;
  if (monthBundle && calendarMonthParam) {
    calendarCrest = (await getTenantClubCrestUrlCached(tenantContext.id)) ?? null;
    const filteredCalendarItems = filterNormalizedCalendarItemsForProgrammeFilters(
      monthBundle.items,
      filters,
      timeZone,
    );
    const itemsByDayKey = recordFromFilteredCalendarItems(filteredCalendarItems, timeZone);
    const calendarHref = buildMeinProgrammHref(urlState, { month: calendarMonthParam });
    for (const [day, items] of Object.entries(itemsByDayKey)) {
      itemsByDayKey[day] = items.map((item) =>
        item.semanticType === "TASK" && item.deepLink
          ? { ...item, deepLink: withTaskReturnTo(item.deepLink, calendarHref + "&tag=" + day) }
          : item,
      );
    }
    const calendarTimeLabels = buildCalendarTimeLabelById(filteredCalendarItems, fmtCfg);

    const kalenderUrlState: PersonalKalenderUrlState = {
      month: calendarMonthParam,
      quelle: urlState.quelle,
    };

    const buildNavigationHref = (
      patch: Partial<PersonalKalenderUrlState>,
      current: PersonalKalenderUrlState,
    ) =>
      buildMeinProgrammHref(urlState, {
        view: "kalender",
        month: patch.month ?? current.month,
        quelle: patch.quelle ?? current.quelle,
      });

    const todayHref = buildMeinProgrammHref(urlState, {
      view: "kalender",
      month: resolveMatchcenterMonthWindow({ now, timeZone }).param,
    });

    const destination = typeof params.kalender === "string" && ["outlook", "google", "apple", "other"].includes(params.kalender)
      ? params.kalender : undefined;
    const invited = destination && typeof params.einladung === "string"
      ? filteredCalendarItems.find(item => item.id === params.einladung && item.semanticType !== "TASK")
      : undefined;
    calendarSection = (
      <>
      {destination && !monthBundle.failedSources?.includes("termine") && (invited?.status === "scheduled" ? (
        <AddToCalendar key={invited.id + destination} resourceKey={invited.id} title={invited.title}
          model={invited.canonicalPresentation} status={invited.status} destination={destination}
          scheduleLabel={calendarTimeLabels[invited.id] ?? ""} />
      ) : (
        <p role="status">Termin nicht verfügbar. Bitte prüfe den aktiven Verein und das aktuelle Datum.</p>
      ))}
      <PersonalKalenderWorkspace
        tenantClub={buildClubIdentity({ id: tenantContext.id, displayName: tenantContext.name, logoUrl: calendarCrest })}
        initialDayKey={typeof params.tag === "string" ? params.tag : undefined}
        itemsByDayKey={itemsByDayKey}
        timeLabelById={calendarTimeLabels}
        timeZone={timeZone}
        urlState={kalenderUrlState}
        supported={monthBundle.supported}
        failedSources={monthBundle.failedSources}
        todayHref={todayHref}
        tenantDisplayNames={[tenantContext.name].filter(Boolean)}
        buildNavigationHref={buildNavigationHref}
      />
      </>
    );
  }

  const canManageTrainings = permissionKeys.includes(PERMISSIONS.TRAININGS_MANAGE);
  const canManageEvents = permissionKeys.includes(PERMISSIONS.EVENTS_MANAGE);
  const canCreate =
    canManageTrainings ||
    canManageEvents ||
    permissionKeys.includes(PERMISSIONS.WOCHENPLAN_MANAGE);

  let createMenu: ReactNode = null;
  if (canCreate && userId) {
    const tenantLogoUrl = monthBundle ? calendarCrest : await getTenantClubCrestUrlCached(tenantContext.id);
    const permissions = resolveSceActivityCreatePermissionsFromFlags({
      canManageTrainings,
      canManageEvents,
    });
    const menuProps = await buildSceActivityCreateMenuProps({
      tenantId: tenantContext.id,
      userId,
      timeZone,
      tenantClubName: tenantContext.name,
      tenantLogoUrl,
      permissions,
    });
    createMenu = <SceActivityCreateMenu {...menuProps} />;
  }

  const programmeUrlStateForSwitcher: MeinProgrammUrlState = urlState;

  return (
    <PageShell>
      <SceWorkspaceChrome
        breadcrumbs={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Mein Programm" },
        ]}
        header={{
          title: "Mein Programm",
          description:
            "Deine relevanten Trainings, Spiele, Turniere und Veranstaltungen — chronologisch oder im Kalender.",
          primaryAction: createMenu,
        }}
        contentClassName="space-y-4"
      >
      <div className="space-y-4" data-testid="mein-programm-workspace">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <ProgrammeViewSwitcher
            basePath="/dashboard/mein-programm"
            urlState={programmeUrlStateForSwitcher}
            viewHrefs={{
              liste: buildMeinProgrammHref(urlState, { view: "liste" }),
              kalender: buildMeinProgrammHref(urlState, { view: "kalender", month: calendarMonthParam ?? urlState.month }),
            }}
          />
        </div>

        {budgetScope?.options.length ? <OwnTeamBudgetOverview options={budgetScope.options} selected={budgetSelected} snapshot={budgetSnapshot} view={urlState.view} /> : null}

        {tasksOnly && monthBundle?.supported ? (
          <p role="status" className="text-sm text-[var(--text-2)]">
            Nur eigene Aufgaben mit Fälligkeit. Team und Aktivität filtern ausschliesslich Termine.
          </p>
        ) : null}
        {!tasksOnly && (
          <PersonalProgrammeFilterBar urlState={urlState} teamLabels={teamLabels} />
        )}

        {urlState.view === "kalender" ? (
          calendarSection
        ) : (
          <PersonalProgrammeListeView
            items={filteredItems}
            timeZone={timeZone}
            locale={locale}
            supported={programmeLoaded?.supported ?? false}
            filtersActive={filtersActive}
            fmtCfg={fmtCfg}
          />
        )}
      </div>
      </SceWorkspaceChrome>
    </PageShell>
  );
}
