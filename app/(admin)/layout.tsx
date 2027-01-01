import AccessRefresh from "@/components/admin/layout/AccessRefresh";
import { dashboardStartup } from "@/lib/dashboard/preview-startup";
import { cookies } from "next/headers";
import { isolatedPreview } from "@/lib/db/preview-capacity";
﻿import { getRequestAuthSession } from "@/lib/auth/get-request-auth-session";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import type { ReactNode } from "react";
import AdaptiveClubNavigation from "@/components/admin/layout/AdaptiveClubNavigation";
import PlatformAppShellNavigation from "@/components/admin/layout/PlatformAppShellNavigation";
import ImpersonationSafetyChrome from "@/components/admin/layout/ImpersonationSafetyChrome";
import { getActiveTenant } from "@/lib/tenants/active-tenant";
import { generateTenantCssVars } from "@/lib/tenant-runtime/theme";
import { getPersonProfileByUserIdCached } from "@/lib/server/request-cache";
import { resolveAccountIdentityName } from "@/lib/people/identity";
import { resolveWorkspaceContextFromSessionUser } from "@/lib/workspace/workspace-context";
import { SCE_AUTHENTICATED_APP_SHELL_CLASS } from "@/lib/shell/sce-app-background";
import { SCE_APP_SHELL_GLOBAL_NAV_CLASS } from "@/lib/shell/sce-app-shell-nav";
import { SCE_APP_MAIN_COLUMN } from "@/lib/shell/responsive-layout";
import { SceApplicationPageGrid } from "@/components/sce/shell/SceApplicationPageGrid";
import "./authenticated-shell.css";
import "./global-app-navigation.css";
import "./adaptive-club-navigation.css";
import { resolvePersonalParticipationNavCapability } from "@/lib/personal-actions/access";
import { resolveShellNavigationPermissionKeys } from "@/lib/nav/resolve-shell-navigation-permission-keys";
import { userHasVereinsleitungWorkspaceAccess } from "@/lib/permissions/vereinsleitung-workspace-access";
import {
  initSceHotfixLogin01DashboardTrace,
  logSceHotfixLogin01Milestone,
  runWithSceHotfixLogin01Trace,
  sceHotfixLogin01TraceEnabled,
} from "@/lib/incident/sce-hotfix-login-01-trace";
import { SportingActivityDetailProvider } from "@/components/sporting-activity/detail/SportingActivityDetailProvider";
import { sceWhiteEditionThemeDataAttributes } from "@/lib/design-system/sce-white-edition-flag";

type AdminLayoutProps = {
  children: ReactNode;
};

export const dynamic = "force-dynamic";

function loadNavigation(userId: string, actorUserId: string, activeTenantId: string | null) {
  // Start the identity and permission reads together with the tenant context. Retain early failures until joined.
  return Promise.all([
    getPersonProfileByUserIdCached(userId, activeTenantId),
    resolveShellNavigationPermissionKeys({ effectiveUserId: actorUserId, activeTenantId }),
    activeTenantId
      ? sceHotfixLogin01TraceEnabled()
        ? runWithSceHotfixLogin01Trace("layout-participation-nav", () =>
            resolvePersonalParticipationNavCapability({
              tenantId: activeTenantId,
              userId,
            }),
          )
        : resolvePersonalParticipationNavCapability({
            tenantId: activeTenantId,
            userId,
          })
      : Promise.resolve(false),
    activeTenantId
      ? userHasVereinsleitungWorkspaceAccess(actorUserId, activeTenantId)
      : Promise.resolve(false),
  ]).then(values => ({ values }), (error: unknown) => ({ error }));
}

export default async function AdminLayout({ children }: AdminLayoutProps) {
  // The mobile trial fallback holds the first meaningful dashboard paint behind
  // the shell reveal. Mobile requests already have a constrained viewport and
  // benefit from one authenticated server pass; keep the streaming trial for
  // desktop where its fallback is useful and measured.
  const requestHeaders = await import("next/headers").then(({ headers: getHeaders }) => getHeaders?.());
  const userAgent = requestHeaders?.get("user-agent") ?? "";
  const mobileRequest = /Android|iPhone|iPad|iPod|Mobile/i.test(userAgent);
  // Measure shell delivery without changing pool limits or session initialisation.
  if (process.env.SCE_STREAM_SHELL_TRIAL === "1" && isolatedPreview() && !mobileRequest) {
    // A cookie is only a scheduling hint. The nested layout always authenticates
    // before rendering children. Keep ordinary anonymous redirects unstreamed.
    const jar = await cookies();
    if (jar.getAll().some(({ name }) => /^(?:__Secure-)?(?:authjs|next-auth)\.session-token(?:\.\d+)?$/.test(name))) {
      return (
        <Suspense fallback={
          <div {...sceWhiteEditionThemeDataAttributes()} className="sce-warm-layout min-h-screen" aria-busy="true" data-sce-shell-loading="">
            <div style={{ height: "calc(var(--topnav-height) + 1px)", background: "var(--sce-app-chrome)" }} />
            <div role="status" className="mx-auto max-w-[1400px] px-5 py-8">
              <span className="sr-only">Wird geladen …</span>
              <div className="h-7 w-48 rounded-md bg-black/5 motion-safe:animate-pulse" />
            </div>
          </div>
        }>
          <AuthenticatedLayout>{children}</AuthenticatedLayout>
        </Suspense>
      );
    }
  }
  return AuthenticatedLayout({ children });
}

async function AuthenticatedLayout({ children }: AdminLayoutProps) {
  if (sceHotfixLogin01TraceEnabled()) {
    await initSceHotfixLogin01DashboardTrace();
  }

  const session = sceHotfixLogin01TraceEnabled()
    ? await runWithSceHotfixLogin01Trace("layout-auth", () => getRequestAuthSession())
    : await getRequestAuthSession();

  if (!session?.user) {
    redirect("/login");
  }

  if (sceHotfixLogin01TraceEnabled()) {
    logSceHotfixLogin01Milestone("T1_AUTH");
  }

  // RPERM-04: resolve tenant context through the single tenant-resolution helper
  // (session.user.activeTenantId, derived from TenantMembership — never the legacy
  // User.tenantId column). generateTenantCssVars() applies PLATFORM_BRANDING
  // defaults when null, so the layout is always safe even for platform-only
  // administrators with no active tenant.
  const activeTenantId = session.user.activeTenantId ?? null;
  const workspaceContext = resolveWorkspaceContextFromSessionUser(session.user);

  const actorUserId = session.user.effectiveUserId ?? session.user.id;
  const navigation = loadNavigation(session.user.id, actorUserId, activeTenantId);
  const ctx = await (sceHotfixLogin01TraceEnabled()
    ? runWithSceHotfixLogin01Trace("layout-tenant", () => getActiveTenant())
    : getActiveTenant());

  if (sceHotfixLogin01TraceEnabled()) {
    logSceHotfixLogin01Milestone("T2_TENANT");
  }

  const tenantCssVars = generateTenantCssVars(ctx);
  const expiresInMs = process.env.NODE_ENV === "test" && process.env.SCE_TEMPORARY_READ_REHEARSAL === "1"
    ? await (await import("@/lib/permissions/services/temporary-read-refresh")).nextTemporaryReadRefresh(
        (await import("@/lib/db/prisma")).prisma, session.user)
    : null;

  // Impersonation must show the linked identity before private content appears.
  // The navigation read shares this same request-scoped profile.
  const shellIdentity = resolveAccountIdentityName({
    linkedPerson: session.user.isImpersonating
      ? await getPersonProfileByUserIdCached(session.user.id, activeTenantId)
      : null,
    sessionFirstName: session.user.firstName,
    sessionLastName: session.user.lastName,
    tenantName: ctx?.name,
  });
  // The shell and permission-projected navigation share the first paint. A
  // separate streamed reveal can cost React's entire reveal batching window.
  // The reads were started concurrently with tenant resolution above.
  const resolvedNavigation = await navigation;
  if ("error" in resolvedNavigation) throw resolvedNavigation.error;
  const whiteEditionTheme = sceWhiteEditionThemeDataAttributes();

  return (
    <div
      className={`sce-warm-layout flex min-h-screen flex-col ${SCE_AUTHENTICATED_APP_SHELL_CLASS} ${SCE_APP_SHELL_GLOBAL_NAV_CLASS}`}
      style={tenantCssVars as React.CSSProperties}
      data-sce-shell-startup={process.env.SCE_STREAM_SHELL_TRIAL === "1" ? dashboardStartup() : undefined}
      data-sce-modal-background
      data-sce-adaptive-club={workspaceContext === "club" ? "" : undefined}
      {...whiteEditionTheme}
    >
      <AccessRefresh expiresInMs={expiresInMs} />
      <div className="sce-authenticated-sticky-shell-chrome">
        <div className="sce-authenticated-safety-chrome-stack">
          <ImpersonationSafetyChrome
            initialState={{
              isImpersonating: Boolean(session.user.isImpersonating),
              effectiveDisplayName:
                `${shellIdentity.firstName} ${shellIdentity.lastName}`.trim() ||
                session.user.email,
              actorDisplayName:
                session.user.actorName?.trim() ||
                session.user.actorEmail ||
                "Administrator",
            }}
          />
        </div>

        <ResolvedNavigation
          key={JSON.stringify([session.user.id, actorUserId, activeTenantId, session.user.activeMembershipId, workspaceContext, Boolean(session.user.isImpersonating)])}
          data={resolvedNavigation}
          workspaceContext={workspaceContext}
          clubName={ctx?.name}
          logoUrl={ctx?.logoUrl}
          firstName={session.user.firstName ?? ""}
          lastName={session.user.lastName ?? ""}
          email={session.user.email}
        />
      </div>

      <div className={`${SCE_APP_MAIN_COLUMN} sce-app-main-with-mobile-nav`}>
        <SceApplicationPageGrid workspaceClassName="flex min-h-0 flex-1 flex-col py-6 lg:py-7">
          <SportingActivityDetailProvider
            fmtCfg={{
              locale: ctx?.locale ?? "de-CH",
              timezone: ctx?.timezone ?? "Europe/Zurich",
            }}
          >
            {children}
          </SportingActivityDetailProvider>
        </SceApplicationPageGrid>
      </div>
    </div>
  );
}

type NavigationProps = Pick<React.ComponentProps<typeof PlatformAppShellNavigation>,
  "workspaceContext" | "clubName" | "logoUrl" | "firstName" | "lastName" | "email" | "imageUrl">;

function ResolvedNavigation({ data, ...identity }: NavigationProps & {
  data: Awaited<ReturnType<typeof loadNavigation>>;
}) {
  const result = data;
  if ("error" in result) throw result.error;
  const [linkedPersonProfile, shellNavigationPermissionKeys, personalActionsModule, vereinsleitungWorkspace] = result.values;
  // The linked profile is request-scoped and shares the shell projection.
  const shellIdentity = resolveAccountIdentityName({
    linkedPerson: linkedPersonProfile,
    sessionFirstName: identity.firstName,
    sessionLastName: identity.lastName,
    tenantName: identity.clubName,
  });
  const Navigation = identity.workspaceContext === "platform" ? PlatformAppShellNavigation : AdaptiveClubNavigation;
  return (
    <Navigation
      {...identity}
      firstName={shellIdentity.firstName}
      lastName={shellIdentity.lastName}
      imageUrl={linkedPersonProfile?.imageUrl ?? null}
      permissionKeys={shellNavigationPermissionKeys}
      navCapabilities={{ personalActionsModule, vereinsleitungWorkspace }}
    />
  );
}
