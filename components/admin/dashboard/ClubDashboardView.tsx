import { getRequestAuthSession } from "@/lib/auth/get-request-auth-session";
import { getTranslations } from "next-intl/server";
import type { Session } from "next-auth";
import { getActiveTenant } from "@/lib/tenants/active-tenant";
import { getPersonalizedGreeting, resolveDashboardFirstName } from "@/lib/dashboard/greeting";
import { getPersonProfileByUserIdCached } from "@/lib/server/request-cache";
import { accountInitials, resolveAccountIdentityName } from "@/lib/people/identity";
import { getActorContext } from "@/lib/visibility/get-actor-context";
import {
  PersonalDashboardCockpitGreeting,
} from "@/components/ui/dashboard";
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
  const [session, ctx] = await Promise.all([
    authenticatedSession === undefined ? getRequestAuthSession() : authenticatedSession,
    getActiveTenant(),
  ]);
  if (sceHotfixLogin01TraceEnabled()) {
    logSceHotfixLogin01StepDone("tenant");
    logSceHotfixLogin01Milestone("T2_TENANT");
  }
  const tenantId = ctx?.id;

  const [actor, profile, heroState, tWelcome] = await Promise.all([
    session?.user && tenantId ? getActorContext(session.user, tenantId) : null,
    session?.user?.id && tenantId && tenantId === session.user.activeTenantId
      ? runWithSceHotfixLogin01Trace("person-first-name", () =>
          getPersonProfileByUserIdCached(session.user!.id, tenantId),
        )
      : null,
    session?.user?.id
      ? runWithSceHotfixLogin01Trace("hero-state", () => getUserDashboardHeroState(session.user!.id))
      : null,
    getTranslations("PersonalDashboard.welcome"),
  ]);

  if (sceHotfixLogin01TraceEnabled()) {
    logSceHotfixLogin01Milestone("T3_ACTOR");
  }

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

  const permissionKeys = (actor?.permissionKeys ??
    session?.user?.permissionKeys ??
    []) as PermissionKey[];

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

      {tenantId && session?.user?.id ? (
        <ClubDashboardCommandCenter
          tenantId={tenantId}
          userId={session.user.effectiveUserId ?? session.user.id}
          tenantClubName={ctx?.name ?? ""}
          actor={actor}
          fmtCfg={fmtCfg}
          permissionKeys={permissionKeys}
          calendarMonthParam={calendarMonthParam}
        />
      ) : null}
    </div>
  );
}
