"use client";

import { useSearchParams } from "next/navigation";
import type { VorhabenWorkspaceSnapshot } from "@/lib/club-development/vorhaben-workspace";
import dynamic from "next/dynamic";

import UmsetzungsplanungWorkspace from "./UmsetzungsplanungWorkspace";
import type { UmsetzungsplanungPhaseCardItem } from "./UmsetzungsplanungPhaseCard";
import VereinsentwicklungConnectedWorkspaceNav from "./VereinsentwicklungConnectedWorkspaceNav";
import {
  CD_WORKSPACE_PRIORITAETEN_QUERY,
  parseVorhabenUmsetzungView,
} from "@/lib/club-development/vereinsentwicklung-workspace-routing";

const InitiativeBacklogWorkspace = dynamic(() => import("./InitiativeBacklogWorkspace"));
const VorhabenAufgabenWorkspace = dynamic(() => import("./VorhabenAufgabenWorkspace"));

type BacklogRow = React.ComponentProps<typeof InitiativeBacklogWorkspace>["initialInitiatives"][number];

type FilterTarget = {
  id: string;
  title: string;
};

type Props = {
  permissionKeys: string[];
  hasPlanningAccess: boolean;
  orgEinheitFilterLabel?: string | null;
  snapshot: VorhabenWorkspaceSnapshot | null;
  initialTargetId: string | null;
  initialInitiativeId: string | null;
  backlogInitiatives: BacklogRow[];
  backlogCanManage: boolean;
  backlogCanView: boolean;
  backlogTargetId: string | null;
  filterTarget: FilterTarget | null;
  sprints: UmsetzungsplanungPhaseCardItem[];
  canManageSprints: boolean;
  plannedSprintRanks?: Record<string, number>;
  showPrioritaetenDefault: boolean;
};

export default function VorhabenUndUmsetzungWorkspaceClient({
  permissionKeys,
  hasPlanningAccess,
  orgEinheitFilterLabel = null,
  snapshot,
  initialTargetId,
  initialInitiativeId,
  backlogInitiatives,
  backlogCanManage,
  backlogCanView,
  backlogTargetId,
  filterTarget,
  sprints,
  canManageSprints,
  plannedSprintRanks = {},
  showPrioritaetenDefault,
}: Props) {
  const searchParams = useSearchParams();
  const activeView = parseVorhabenUmsetzungView(searchParams.get("ansicht"));
  const showPrioritaeten =
    searchParams.get(CD_WORKSPACE_PRIORITAETEN_QUERY) === "1" || showPrioritaetenDefault;

  const connectedActiveView =
    activeView === "umsetzungsphasen"
      ? "umsetzungsplanung"
      : activeView === "aufgaben"
        ? "aufgaben"
        : "aufgaben";

  return (
    <>
      <VereinsentwicklungConnectedWorkspaceNav
        permissionKeys={permissionKeys}
        hasPlanningAccess={hasPlanningAccess}
        activeView={connectedActiveView}
      />
      {activeView === "vorhaben" && snapshot ? (
      <div className="space-y-4">
        {showPrioritaeten && backlogCanView ? (
          <InitiativeBacklogWorkspace
            initialInitiatives={backlogInitiatives}
            canManage={backlogCanManage}
            canView={backlogCanView}
            initialTargetId={backlogTargetId}
            filterTarget={filterTarget}
            showPrioritaetenActive
          />
        ) : (
          <VorhabenAufgabenWorkspace
            variant="vorhaben"
            initialSnapshot={snapshot}
            initialTargetId={initialTargetId}
            initialInitiativeId={initialInitiativeId}
            filterTarget={filterTarget}
            showPrioritaetenControl={backlogCanView}
            showPrioritaetenActive={showPrioritaeten && backlogCanView}
            orgEinheitFilterLabel={orgEinheitFilterLabel}
          />
        )}
      </div>
      ) : null}
      {activeView === "aufgaben" && snapshot ? (
      <div className="space-y-4">
        <VorhabenAufgabenWorkspace
          variant="aufgaben"
          initialSnapshot={snapshot}
          initialTargetId={initialTargetId}
          initialInitiativeId={initialInitiativeId}
          orgEinheitFilterLabel={orgEinheitFilterLabel}
        />
      </div>
      ) : null}
      {activeView === "umsetzungsphasen" ? (
      <div className="space-y-4">
        <UmsetzungsplanungWorkspace
          sprints={sprints}
          canManageSprints={canManageSprints}
          orgEinheitFilterLabel={orgEinheitFilterLabel}
          plannedSprintRanks={plannedSprintRanks}
        />
      </div>
      ) : null}
    </>
  );
}