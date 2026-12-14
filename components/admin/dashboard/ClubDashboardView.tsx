import { dashboardStartup } from "@/lib/dashboard/preview-startup";
import { Suspense } from "react";
import { PersonalDashboardCommandCenterLoadingSurface } from "./PersonalDashboardCommandCenterLoadingSurface";
import type { ClubDashboardCommandCenterProps } from "./ClubDashboardCommandCenter";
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
import { getUserDashboardHeroState } from "@/lib/dashboard/dashboard-hero-image";
import type { HeroImageTransform } from "@/lib/dashboard/dashboard-hero-position";
import { formatTodayDate } from "@/lib/tenant-runtime/formatters";
import type { PermissionKey } from "@/lib/permissions/permissions";
import {
  logSceHotfixLogin01Milestone,
  logSceHotfixLogin01Step,
  logSceHotfixLogin01StepDone,
  runWithSceHotfixLogin01Trace,
  sceHotfixLogin01TraceEnabled,
} from "@/lib/incident/sce-hotfix-login-01-trace";
import ClubDashboardCommandCenter from "./ClubDashboardCommandCenter";
import { SCE_PAGE_SHELL_WIDTH_CLASS } from "@/lib/shell/sce-page-layout";

type ClubDashboardViewProps = {
  calendarMonthParam?: string | null;
  /** When provided by the dashboard page, avoids a second auth() round-trip. */
  authenticatedSession?: Session | null;
};

export default async function ClubDashboardView({
  calendarMonthParam = null,
  authenticatedSession,
}: ClubDashboardViewProps) {
  if (sceHotfixLogin01TraceEnabled()) {
    logSceHotfixLogin01Step("tenant");
  }
  const sessionPromise = authenticatedSession === undefined
    ? getRequestAuthSession()
    : Promise.resolve(authenticatedSession);
  // The hero belongs to the signed-in account and does not depend on tenant resolution.
  const heroPromise = sessionPromise.then(session => {
    const userId = session?.user?.id;
    return userId
      ? runWithSceHotfixLogin01Trace("hero-state", () => getUserDashboardHeroState(userId))
      : null;
  });
  // Observe early failures until the profile and hero are joined below.
  void heroPromise.catch(() => null);
  const [session, ctx] = await Promise.all([
    sessionPromise,
    getActiveTenant(),
  ]);
  if (sceHotfixLogin01TraceEnabled()) {
    logSceHotfixLogin01StepDone("tenant");
    logSceHotfixLogin01Milestone("T2_TENANT");
  }
  const tenantId = ctx?.id;

  const actor = session?.user && tenantId ? getDashboardActor(session.user.id, tenantId) : null;
  const [profile, heroState, tWelcome] = await Promise.all([
    session?.user?.id && tenantId && tenantId === session.user.activeTenantId
      ? runWithSceHotfixLogin01Trace("person-first-name", () =>
          getPersonProfileByUserIdCached(session.user!.id, tenantId),
        )
      : null,
    heroPromise,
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

  const fmtCfg = {
    locale: ctx?.locale ?? "de-CH",
    timezone: ctx?.timezone ?? undefined,
  };

  const todayFormatted = formatTodayDate(fmtCfg);
  const greeting = getPersonalizedGreeting(firstName);
  const displayName = firstName?.trim() || undefined;

  const heroTransform: HeroImageTransform | undefined = heroState
    ? {
        zoom: heroState.zoom,
        positionX: heroState.positionX,
        positionY: heroState.positionY,
      }
    : undefined;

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
        initialBackgroundImageUrl={heroState?.imageUrl ?? null}
        initialBackgroundTransform={heroTransform}
      />

      {tenantId && session?.user?.id && actor ? (
        <Suspense fallback={<PersonalDashboardCommandCenterLoadingSurface mode="workspace" />}>
          <AuthorizedDashboardSections
            tenantId={tenantId}
            userId={session.user.effectiveUserId ?? session.user.id}
            tenantClubName={ctx?.name ?? ""}
            actorPromise={actor}
            fmtCfg={fmtCfg}
            calendarMonthParam={calendarMonthParam}
          />
        </Suspense>
      ) : null}
    </div>
  );
}

async function AuthorizedDashboardSections({
  actorPromise, ...props
}: Omit<ClubDashboardCommandCenterProps, "actor" | "permissionKeys"> & {
  actorPromise: ReturnType<typeof getDashboardActor>;
}) {
  const actor = await actorPromise;
  if (sceHotfixLogin01TraceEnabled()) logSceHotfixLogin01Milestone("T3_ACTOR");
  return <ClubDashboardCommandCenter {...props} actor={actor} permissionKeys={actor.permissionKeys as PermissionKey[]} />;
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
