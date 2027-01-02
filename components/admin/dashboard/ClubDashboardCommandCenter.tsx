import { dashboardPhase } from "@/lib/dashboard/preview-startup";
import { Suspense } from "react";
import { resolveBeforeInitialRenderDeadline } from "@/lib/sce/initial-render-budget";
import type { PermissionKey } from "@/lib/permissions/permissions";
import { finishSceHotfixLogin01DashboardTrace, logSceHotfixLogin01Milestone, runWithSceHotfixLogin01Trace } from "@/lib/incident/sce-hotfix-login-01-trace";
import { SceHotfixLogin01DashboardClientMarks } from "@/components/admin/dashboard/SceHotfixLogin01DashboardClientMarks";
import { PersonalDashboardSectionPendingFallback } from "./PersonalDashboardSectionPendingFallback";
import { loadClubDashboardAttentionSectionAsyncNode } from "./sections/ClubDashboardAttentionSectionAsync";
import { loadClubDashboardProgrammeSectionAsyncNode } from "./sections/ClubDashboardProgrammeSectionAsync";
import { loadClubDashboardTasksSectionAsyncNode } from "./sections/ClubDashboardTasksSectionAsync";
import { loadClubDashboardQuickAccessSectionAsyncNode } from "./sections/ClubDashboardQuickAccessSectionAsync";
import { toPersonalDashboardSectionContext, type ClubDashboardSectionsBaseProps } from "./sections/ClubDashboardSectionContext";

export type ClubDashboardCommandCenterProps = ClubDashboardSectionsBaseProps & {
  preparedWorkspace?: ReturnType<typeof prepareClubDashboardWorkspace>;
};

type WorkspaceNodes = Awaited<ReturnType<typeof loadClubDashboardWorkspace>>;

// Start the same permission-projected reads during greeting preparation. The
// state is private to this request; errors remain attached until the boundary.
export function prepareClubDashboardWorkspace(input: ClubDashboardSectionsBaseProps) {
  return trackWorkspace(loadForContext(input));
}

function loadForContext(input: ClubDashboardSectionsBaseProps) {
  return loadClubDashboardWorkspace({ ...input, sectionContext: toPersonalDashboardSectionContext(input) });
}

/** Do not delay the greeting while authorization and section reads settle.
 * A private workspace never starts until its actor has been resolved. */
export function prepareAuthorizedClubDashboardWorkspace(
  input: Omit<ClubDashboardSectionsBaseProps, "actor" | "permissionKeys" | "sectionContext">,
  actor: Promise<NonNullable<ClubDashboardSectionsBaseProps["actor"]>>,
) {
  return trackWorkspace(actor.then(resolvedActor => loadForContext({
    ...input, actor: resolvedActor, permissionKeys: [...resolvedActor.permissionKeys] as PermissionKey[],
  })));
}

function trackWorkspace(work: Promise<WorkspaceNodes>) {
  let ready: WorkspaceNodes | undefined;
  const settled = work.then(
    value => { ready = value; return { kind: "ready" as const, value }; },
    (error: unknown) => ({ kind: "failed" as const, error }),
  );
  return { settled, getReady: () => ready };
}

/** Reuse the outer route's deadline, never start a new settling window.
 * A fast workspace can be present in the first HTML instead of a hidden
 * streamed segment; slow and failed work still belongs to its boundary. */
export async function settlePreparedClubDashboardWorkspace(
  prepared: ReturnType<typeof prepareClubDashboardWorkspace>,
  deadline: number,
): Promise<void> {
  if (!prepared.getReady() && performance.now() < deadline) {
    await resolveBeforeInitialRenderDeadline(prepared.settled, deadline);
  }
}

export default function ClubDashboardCommandCenter(props: ClubDashboardCommandCenterProps) {
  return <PreparedClubDashboardCommandCenter preparedWorkspace={props.preparedWorkspace ?? prepareClubDashboardWorkspace(props)} />;
}

export function PreparedClubDashboardCommandCenter({ preparedWorkspace: prepared }: {
  preparedWorkspace: ReturnType<typeof prepareClubDashboardWorkspace>;
}) {
  finishSceHotfixLogin01DashboardTrace();
  const ready = prepared.getReady();

  return (
    <div className="flex min-w-0 flex-col gap-4" data-testid="club-dashboard-command-center">
      <SceHotfixLogin01DashboardClientMarks />
      {/* A ready workspace needs no streamed insertion. Keep the same slow
          fallback when the authorized data is still in flight. */}
      {ready ? renderClubDashboardWorkspace(ready) : (
        <Suspense fallback={<PersonalDashboardSectionPendingFallback mode="workspace" />}>
          <ResolvedClubDashboardWorkspace prepared={prepared} />
        </Suspense>
      )}
    </div>
  );
}

// Resolve the four independently authorised reads concurrently before rendering the one stable grid.
async function loadClubDashboardWorkspace(props: ClubDashboardSectionsBaseProps) {
  const authorizedMs = dashboardPhase();
  const [programme, tasks, attention, quickAccess] = await Promise.all([
    runWithSceHotfixLogin01Trace("workspace-programme", () => loadClubDashboardProgrammeSectionAsyncNode(props)),
    runWithSceHotfixLogin01Trace("workspace-tasks", () => loadClubDashboardTasksSectionAsyncNode(props)),
    runWithSceHotfixLogin01Trace("workspace-attention", () => loadClubDashboardAttentionSectionAsyncNode(props)),
    runWithSceHotfixLogin01Trace("workspace-quickaccess", () => loadClubDashboardQuickAccessSectionAsyncNode(props)),
  ]);
  logSceHotfixLogin01Milestone("T_WORKSPACE_READY");
  return { programme, tasks, attention, quickAccess, authorizedMs };
}

async function ResolvedClubDashboardWorkspace({ prepared }: { prepared: ReturnType<typeof prepareClubDashboardWorkspace> }) {
  const result = await prepared.settled;
  if (result.kind === "failed") throw result.error;
  return renderClubDashboardWorkspace(result.value);
}

function renderClubDashboardWorkspace({ programme, tasks, attention, quickAccess, authorizedMs }: WorkspaceNodes) {
  return (
    <div
      className="grid min-w-0 items-start gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] xl:gap-4"
      data-sce-authorized-ms={authorizedMs}
      data-testid="personal-dashboard-workspace"
      data-sce-dashboard-layout="personal-day"
    >
      <div className="contents xl:flex xl:min-w-0 xl:flex-col xl:gap-4">
        <div className="order-2 min-w-0 xl:order-none">
          {programme}
        </div>
        <div className="order-3 min-w-0 empty:hidden xl:order-none">
          {tasks}
        </div>
      </div>
      <div className="contents xl:flex xl:min-w-0 xl:flex-col xl:gap-4">
        <div className="order-1 min-w-0 empty:hidden xl:order-none">
          {attention}
        </div>
        <div className="order-4 min-w-0 space-y-4 xl:order-none">
          {quickAccess}
        </div>
      </div>
    </div>
  );
}
