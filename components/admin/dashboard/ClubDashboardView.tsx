import { dashboardStartup } from "@/lib/dashboard/preview-startup";
﻿import { getRequestAuthSession } from "@/lib/auth/get-request-auth-session";
import { getTranslations } from "next-intl/server";
import type { Session } from "next-auth";
import { ownAccountMembershipScope } from "@/lib/auth/active-tenant-membership";
import { resolvePersonalContext } from "@/lib/dashboard/personal-context";
import { getActiveTenant } from "@/lib/tenants/active-tenant";
import { getPersonalizedGreeting, resolveDashboardFirstName } from "@/lib/dashboard/greeting";
import { getPersonProfileByUserIdCached } from "@/lib/server/request-cache";
import { accountInitials, resolveAccountIdentityName } from "@/lib/people/identity";
import { getDashboardActor } from "@/lib/dashboard/render-actor";
import {
  PersonalDashboardCockpitGreeting,
} from "@/components/ui/dashboard/PersonalDashboardCockpitGreeting";
import { formatTodayDate } from "@/lib/tenant-runtime/formatters";
import {
  logSceHotfixLogin01Milestone,
  logSceHotfixLogin01Step,
  logSceHotfixLogin01StepDone,
  runWithSceHotfixLogin01Trace,
  sceHotfixLogin01TraceEnabled,
} from "@/lib/incident/sce-hotfix-login-01-trace";
import { PreparedClubDashboardCommandCenter, prepareAuthorizedClubDashboardWorkspace, settlePreparedClubDashboardWorkspace } from "./ClubDashboardCommandCenter";
import { SCE_PAGE_SHELL_WIDTH_CLASS } from "@/lib/shell/sce-page-layout";

type ClubDashboardViewProps = {
  calendarMonthParam?: string | null;
  /** When provided by the dashboard page, avoids a second auth() round-trip. */
  authenticatedSession?: Session | null;
  /** Absolute deadline shared with the outer route; no separate wait budget. */
  initialWorkspaceDeadline?: number;
};

export async function loadClubDashboardViewNode({
  calendarMonthParam = null,
  authenticatedSession,
  initialWorkspaceDeadline: routeDeadline,
}: ClubDashboardViewProps) {
  if (sceHotfixLogin01TraceEnabled()) {
    logSceHotfixLogin01Step("tenant");
  }
  // Include tenant resolution in the same bounded wait. Authorized reads that
  // finish within 50 ms can ship in the first HTML, avoiding a second browser
  // reveal. Never restart the timer or extend a shorter route deadline.
  const initialWorkspaceDeadline = routeDeadline === undefined
    ? undefined
    : Math.min(routeDeadline, performance.now() + 50);
  const sessionPromise = authenticatedSession === undefined
    ? getRequestAuthSession()
    : Promise.resolve(authenticatedSession);
  // The dashboard page already authenticated this user. Overlap the same
  // render-local context read used by programme and pins with tenant branding.
  // Never prefetch on behalf of a substituted identity. The ordinary callers
  // still await the cached promise and handle its failure, and fresh membership
  // checks after protected hydration remain independent of this read.
  const self = authenticatedSession?.user
    ? ownAccountMembershipScope(authenticatedSession.user)
    : null;
  if (self) {
    void resolvePersonalContext({ tenantId: self.tenantId, userId: self.userId })
      .catch(() => undefined);
  }
  const [session, ctx] = await Promise.all([
    sessionPromise,
    getActiveTenant(),
  ]);
  if (sceHotfixLogin01TraceEnabled()) {
    logSceHotfixLogin01StepDone("tenant");
    logSceHotfixLogin01Milestone("T2_TENANT");
  }
  const tenantId = ctx?.id;

  const fmtCfg = {
    locale: ctx?.locale ?? "de-CH",
    timezone: ctx?.timezone ?? undefined,
  };

  const actor = session?.user && tenantId ? getDashboardActor(session.user.id, tenantId) : null;
  // Start the authorized workspace in parallel with the greeting. Only use
  // the remaining outer route budget to avoid a hidden streamed reveal on
  // fast reads; the existing boundary still handles slower data.
  const dashboardUser = session?.user;
  const preparedWorkspace = actor && tenantId && dashboardUser?.id
    ? prepareAuthorizedClubDashboardWorkspace({
        tenantId,
        userId: dashboardUser.effectiveUserId ?? dashboardUser.id,
        tenantClubName: ctx?.name ?? "",
        fmtCfg,
        calendarMonthParam,
      }, actor.then(resolvedActor => {
        if (sceHotfixLogin01TraceEnabled()) logSceHotfixLogin01Milestone("T3_ACTOR");
        return resolvedActor;
      }))
    : null;
  const [profile, tWelcome] = await Promise.all([
    session?.user?.id && tenantId && tenantId === session.user.activeTenantId
      ? runWithSceHotfixLogin01Trace("person-first-name", () =>
          getPersonProfileByUserIdCached(session.user!.id, tenantId),
        )
      : null,
    getTranslations("PersonalDashboard.welcome"),
  ]);

  const firstName = resolveDashboardFirstName({
    linkedPersonFirstName: profile?.firstName,
    sessionFirstName: session?.user?.firstName,
    tenantName: ctx?.name,
  });

  const identity = resolveAccountIdentityName({
    linkedPerson: profile,
    sessionFirstName: session?.user?.firstName,
    sessionLastName: session?.user?.lastName,
    tenantName: ctx?.name,
  });


  const todayFormatted = formatTodayDate(fmtCfg);
  const greeting = getPersonalizedGreeting(firstName);
  const displayName = firstName?.trim() || undefined;

  const contextLine = [todayFormatted, ctx?.name].filter(Boolean).join(" · ");
  const introLine = tWelcome("subtitle");

  if (preparedWorkspace && initialWorkspaceDeadline !== undefined) {
    await settlePreparedClubDashboardWorkspace(preparedWorkspace, initialWorkspaceDeadline);
  }

  if (sceHotfixLogin01TraceEnabled()) {
    logSceHotfixLogin01Milestone("T1_SHELL");
    logSceHotfixLogin01Milestone("T4_SHELL");
  }

  return (
    <div
      className={`sce-page-shell ${SCE_PAGE_SHELL_WIDTH_CLASS.dashboard} flex w-full min-w-0 flex-col gap-6`}
      data-sce-page-shell
      data-sce-page-width="dashboard"
      data-sce-startup={dashboardStartup()}
      data-testid="personal-command-center"
    >
      <PersonalDashboardCockpitGreeting
        account={session?.user?.id ? {
          imageUrl: profile?.imageUrl,
          initials: accountInitials(identity.firstName, identity.lastName),
        } : undefined}
        greeting={greeting}
        highlightName={displayName}
        contextLine={contextLine}
        introLine={introLine}
      />

      {preparedWorkspace ? (
        <PreparedClubDashboardCommandCenter preparedWorkspace={preparedWorkspace} />
      ) : null}
    </div>
  );
}

export default async function ClubDashboardView(props: ClubDashboardViewProps) {
  return loadClubDashboardViewNode(props);
}
