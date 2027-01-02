import { dashboardPhase } from "@/lib/dashboard/preview-startup";
import { Suspense } from "react";
import { finishSceHotfixLogin01DashboardTrace } from "@/lib/incident/sce-hotfix-login-01-trace";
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
  const props = { ...input, sectionContext: toPersonalDashboardSectionContext(input) };
  let ready: WorkspaceNodes | undefined;
  const settled = loadClubDashboardWorkspace(props).then(
    value => { ready = value; return { kind: "ready" as const, value }; },
    (error: unknown) => ({ kind: "failed" as const, error }),
  );
  return { settled, getReady: () => ready };
}

export default function ClubDashboardCommandCenter(props: ClubDashboardCommandCenterProps) {
  finishSceHotfixLogin01DashboardTrace();
  const prepared = props.preparedWorkspace ?? prepareClubDashboardWorkspace(props);
  const ready = prepared.getReady();

  return (
    <div className="@container flex min-w-0 flex-col gap-4" data-testid="club-dashboard-command-center">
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
    loadClubDashboardProgrammeSectionAsyncNode(props),
    loadClubDashboardTasksSectionAsyncNode(props),
    loadClubDashboardAttentionSectionAsyncNode(props),
    loadClubDashboardQuickAccessSectionAsyncNode(props),
  ]);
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
      className="grid min-w-0 items-start gap-4 @min-[52rem]:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]"
      data-sce-authorized-ms={authorizedMs}
      data-testid="personal-dashboard-workspace"
      data-sce-dashboard-layout="personal-day"
    >
      <div className="contents @min-[52rem]:flex @min-[52rem]:min-w-0 @min-[52rem]:flex-col @min-[52rem]:gap-4">
        <div className="order-2 min-w-0 @min-[52rem]:order-none">
          {programme}
        </div>
        <div className="order-3 min-w-0 empty:hidden @min-[52rem]:order-none">
          {tasks}
        </div>
      </div>
      <div className="contents @min-[52rem]:flex @min-[52rem]:min-w-0 @min-[52rem]:flex-col @min-[52rem]:gap-4">
        <div className="order-1 min-w-0 empty:hidden @min-[52rem]:order-none">
          {attention}
        </div>
        <div className="order-4 min-w-0 space-y-4 @min-[52rem]:order-none">
          {quickAccess}
        </div>
      </div>
    </div>
  );
}
