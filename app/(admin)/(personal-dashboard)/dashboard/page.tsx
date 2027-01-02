import { redirect } from "next/navigation";
import { getRequestAuthSession } from "@/lib/auth/get-request-auth-session";
import { loadClubDashboardViewNode } from "@/components/admin/dashboard/ClubDashboardView";
import { renderPersonalDashboardRoute } from "@/components/admin/dashboard/PersonalDashboardRouteContent";
import { startInitialRender } from "@/lib/sce/initial-render-budget";
import { PageShell } from "@/components/ui/page";
import { SceWorkspaceChrome } from "@/components/sce/workspace/SceWorkspaceChrome";
import { resolveWorkspaceContextFromSessionUser } from "@/lib/workspace/workspace-context";
import {
  withSceHotfixLogin01DashboardTrace,
  runWithSceHotfixLogin01Trace,
  sceHotfixLogin01TraceEnabled,
} from "@/lib/incident/sce-hotfix-login-01-trace";

type DashboardPageProps = {
  searchParams?: Promise<{ monat?: string }>;
};

export default async function DashboardPage({
  searchParams = Promise.resolve({}),
}: DashboardPageProps = {}) {
  return withSceHotfixLogin01DashboardTrace(() => loadDashboardPage(searchParams));
}

async function loadDashboardPage(searchParams: NonNullable<DashboardPageProps["searchParams"]>) {
  const session = await runWithSceHotfixLogin01Trace("auth", () => getRequestAuthSession());
  const workspaceContext = resolveWorkspaceContextFromSessionUser(session?.user);

  if (workspaceContext === "platform") {
    redirect("/dashboard/platform");
  }

  const params = sceHotfixLogin01TraceEnabled()
    ? await runWithSceHotfixLogin01Trace("search-params", () => searchParams)
    : await searchParams;

  const { view, deadline } = startInitialRender(async initialWorkspaceDeadline => {
    const personalDashboard = await loadClubDashboardViewNode({
      authenticatedSession: session,
      calendarMonthParam: params.monat ?? null,
      initialWorkspaceDeadline,
    });
    return <PageShell fullWidth>
      <SceWorkspaceChrome breadcrumbs={[{ label: "Dashboard" }]} density="standard">
        {personalDashboard}
      </SceWorkspaceChrome>
    </PageShell>;
  });
  return renderPersonalDashboardRoute(view, deadline);
}
