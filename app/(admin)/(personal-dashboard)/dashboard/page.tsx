import { redirect } from "next/navigation";
import { getRequestAuthSession } from "@/lib/auth/get-request-auth-session";
import { loadClubDashboardViewNode } from "@/components/admin/dashboard/ClubDashboardView";
import { renderPersonalDashboardRoute } from "@/components/admin/dashboard/PersonalDashboardRouteContent";
import { SCE_INITIAL_RENDER_BUDGET_MS } from "@/lib/sce/initial-render-budget";
import { PageShell } from "@/components/ui/page";
import { SceWorkspaceChrome } from "@/components/sce/workspace/SceWorkspaceChrome";
import { resolveWorkspaceContextFromSessionUser } from "@/lib/workspace/workspace-context";
import {
  initSceHotfixLogin01DashboardTrace,
  runWithSceHotfixLogin01Trace,
  sceHotfixLogin01TraceEnabled,
} from "@/lib/incident/sce-hotfix-login-01-trace";

type DashboardPageProps = {
  searchParams?: Promise<{ monat?: string }>;
};

export default async function DashboardPage({
  searchParams = Promise.resolve({}),
}: DashboardPageProps = {}) {
  await initSceHotfixLogin01DashboardTrace();
  const session = await runWithSceHotfixLogin01Trace("auth", () => getRequestAuthSession());
  const workspaceContext = resolveWorkspaceContextFromSessionUser(session?.user);

  if (workspaceContext === "platform") {
    redirect("/dashboard/platform");
  }

  const params = sceHotfixLogin01TraceEnabled()
    ? await runWithSceHotfixLogin01Trace("search-params", () => searchParams)
    : await searchParams;

  const deadline = performance.now() + SCE_INITIAL_RENDER_BUDGET_MS;
  const view = loadClubDashboardViewNode({
    authenticatedSession: session,
    calendarMonthParam: params.monat ?? null,
    initialWorkspaceDeadline: deadline,
  }).then(personalDashboard => (
    <PageShell fullWidth>
      <SceWorkspaceChrome breadcrumbs={[{ label: "Dashboard" }]} breadcrumbsClassName="hidden sm:flex" density="standard">
        {personalDashboard}
      </SceWorkspaceChrome>
    </PageShell>
  ));
  return renderPersonalDashboardRoute(view, deadline);
}
