import { dashboardStartup } from "@/lib/dashboard/preview-startup";
import { resolveBeforeInitialRenderDeadline } from "@/lib/sce/initial-render-budget";
﻿import { getRequestAuthSession } from "@/lib/auth/get-request-auth-session";
import { getTranslations } from "next-intl/server";
import type { Session } from "next-auth";
import { getActiveTenant } from "@/lib/tenants/active-tenant";
import { getPersonalizedGreeting, resolveDashboardFirstName } from "@/lib/dashboard/greeting";
import { getPersonProfileByUserIdCached } from "@/lib/server/request-cache";
import { accountInitials, resolveAccountIdentityName } from "@/lib/people/identity";
import { prisma } from "@/lib/db/prisma";
import { getActiveRenderMembership } from "@/lib/permissions/active-render-membership";
import { getRequestEffectivePermissions } from "@/lib/permissions/request-effective-permissions";
import {
  PersonalDashboardCockpitGreeting,
} from "@/components/ui/dashboard/PersonalDashboardCockpitGreeting";
import { formatTodayDate } from "@/lib/tenant-runtime/formatters";
import type { PermissionKey } from "@/lib/permissions/permissions";
import {
  logSceHotfixLogin01Milestone,
  logSceHotfixLogin01Step,
  logSceHotfixLogin01StepDone,
  runWithSceHotfixLogin01Trace,
  sceHotfixLogin01TraceEnabled,
} from "@/lib/incident/sce-hotfix-login-01-trace";
import ClubDashboardCommandCenter, { prepareClubDashboardWorkspace } from "./ClubDashboardCommandCenter";
import { SCE_PAGE_SHELL_WIDTH_CLASS } from "@/lib/shell/sce-page-layout";

type ClubDashboardViewProps = {
  calendarMonthParam?: string | null;
  /** When provided by the dashboard page, avoids a second auth() round-trip. */
  authenticatedSession?: Session | null;
  /** Shared request-local initial render deadline, not a data load timeout. */
  initialWorkspaceDeadline?: number;
};

export async function loadClubDashboardViewNode({
  calendarMonthParam = null,
  authenticatedSession,
  initialWorkspaceDeadline,
}: ClubDashboardViewProps) {
  if (sceHotfixLogin01TraceEnabled()) {
    logSceHotfixLogin01Step("tenant");
  }
  const sessionPromise = authenticatedSession === undefined
    ? getRequestAuthSession()
    : Promise.resolve(authenticatedSession);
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
  // Only the already resolved session, tenant and actor may start private reads.
  // Let them run concurrently with the greeting/profile and translation work.
  const dashboardUser = session?.user;
  const preparedWorkspace = actor && tenantId && dashboardUser?.id ? actor.then(resolvedActor =>
    prepareClubDashboardWorkspace({
      tenantId,
      userId: dashboardUser.effectiveUserId ?? dashboardUser.id,
      tenantClubName: ctx?.name ?? "",
      actor: resolvedActor,
      permissionKeys: resolvedActor.permissionKeys as PermissionKey[],
      fmtCfg,
      calendarMonthParam,
    }),
  ) : null;
  const [profile, tWelcome, resolvedActor, workspace] = await Promise.all([
    session?.user?.id && tenantId && tenantId === session.user.activeTenantId
      ? runWithSceHotfixLogin01Trace("person-first-name", () =>
          getPersonProfileByUserIdCached(session.user!.id, tenantId),
        )
      : null,
    getTranslations("PersonalDashboard.welcome"),
    actor,
    preparedWorkspace,
  ]);

  // Join only an already authorized, in-flight workspace inside the same finite
  // window. Slow work keeps its original pending/retry/error boundary.
  if (workspace && initialWorkspaceDeadline !== undefined && !workspace.getReady()) {
    await resolveBeforeInitialRenderDeadline(workspace.settled, initialWorkspaceDeadline);
  }

  if (resolvedActor && sceHotfixLogin01TraceEnabled()) logSceHotfixLogin01Milestone("T3_ACTOR");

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

      {tenantId && session?.user?.id && resolvedActor ? (
        <ClubDashboardCommandCenter
          tenantId={tenantId}
          userId={session.user.effectiveUserId ?? session.user.id}
          tenantClubName={ctx?.name ?? ""}
          actor={resolvedActor}
          permissionKeys={resolvedActor.permissionKeys as PermissionKey[]}
          fmtCfg={fmtCfg}
          calendarMonthParam={calendarMonthParam}
          preparedWorkspace={workspace ?? undefined}
        />
      ) : null}
    </div>
  );
}

// Dashboard sections consume permissions only. Never reuse this projection for visibility filters.
async function getDashboardActor(userId: string, tenantId: string) {
  const denied = { userId, tenantId, permissionKeys: [] as string[] };
  try {
    if (!(await getActiveRenderMembership(prisma, userId, tenantId))) return denied;
    const effective = await getRequestEffectivePermissions(userId, tenantId);
    return { userId, tenantId, permissionKeys: [...effective.platform, ...effective.tenant] };
  } catch {
    return denied;
  }
}

export default async function ClubDashboardView(props: ClubDashboardViewProps) {
  return loadClubDashboardViewNode(props);
}
