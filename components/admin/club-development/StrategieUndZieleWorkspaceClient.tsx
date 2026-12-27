"use client";

import { useSearchParams } from "next/navigation";
import type {
  ClubStrategyAuthoringDto,
  GoalStrategy,
  ClubStrategyListItemDto,
} from "@/lib/club-development/club-strategy-service";
import { useMemo } from "react";
import { readGoalList, type GoalListPayload } from "@/lib/club-development/goal-list-payload";
import type { EntityRef } from "@/lib/linking/types";
import dynamic from "next/dynamic";

import VereinsentwicklungConnectedWorkspaceNav from "./VereinsentwicklungConnectedWorkspaceNav";
import { SceContextDirtyGuardProvider } from "@/lib/context-tabs";
import { parseStrategieZieleView } from "@/lib/club-development/vereinsentwicklung-workspace-routing";
import type { TaskOrgUnitPickerOption } from "@/lib/tasks/task-org-options";

type Props = {
  goalGroups?: GoalStrategy[];
  titleInHeading?: boolean;
  embedded?: "strategie" | "ziele";
  permissionKeys: string[];
  hasPlanningAccess: boolean;
  orgEinheitFilterLabel?: string | null;
  strategies: ClubStrategyListItemDto[];
  selectedStrategyId: string | null;
  authoring: ClubStrategyAuthoringDto | null;
  canManageTargets: boolean;
  canCreateTargetTasks: boolean;
  targets: GoalListPayload;
  focusTargetIds: string[];
  availableMeetings: EntityRef[];
  availableDecisions: EntityRef[];
  orgUnitOptions: TaskOrgUnitPickerOption[];
  timeZone: string;
};

const StrategienWorkspaceListPanel = dynamic(() => import("./StrategienWorkspaceListPanel"));
const StrategyAuthoringPanel = dynamic(() => import("./StrategyAuthoringPanel"));
const ZieleWorkspacePanel = dynamic(() => import("./ZieleWorkspacePanel"));

export default function StrategieUndZieleWorkspaceClient({
  embedded,
  titleInHeading,
  goalGroups,
  permissionKeys,
  hasPlanningAccess,
  orgEinheitFilterLabel = null,
  strategies,
  selectedStrategyId,
  authoring,
  canManageTargets,
  canCreateTargetTasks,
  targets: payload,
  focusTargetIds,
  availableMeetings,
  availableDecisions,
  orgUnitOptions,
  timeZone,
}: Props) {
  const targets = useMemo(() => readGoalList(payload), [payload]);
  const searchParams = useSearchParams();
  const activeView = embedded ?? parseStrategieZieleView(searchParams.get("ansicht"));
  const focusSet = new Set(focusTargetIds);

  return (
    <SceContextDirtyGuardProvider>
      {!embedded && <VereinsentwicklungConnectedWorkspaceNav
        permissionKeys={permissionKeys}
        hasPlanningAccess={hasPlanningAccess}
        activeView={activeView === "ziele" ? "ziele" : "strategien"}
      />}

      {activeView === "strategie" && (
      <div className="space-y-4">
        {!selectedStrategyId && <StrategienWorkspaceListPanel
          strategies={strategies}
          selectedStrategyId={selectedStrategyId}
          canManage={canManageTargets}
          orgUnitOptions={orgUnitOptions}
          orgEinheitFilterLabel={orgEinheitFilterLabel}
          timeZone={timeZone}
        />}
        {selectedStrategyId ? (
          authoring ? (
            <StrategyAuthoringPanel
              initial={authoring}
              titleInHeading={titleInHeading}
              strategyProgress={
                strategies.find((row) => row.id === selectedStrategyId) ?? null
              }
              canManage={canManageTargets}
              targets={targets}
              availableMeetings={availableMeetings}
              availableDecisions={availableDecisions}
              orgUnitOptions={orgUnitOptions}
            />
          ) : (
            <p className="text-sm text-[var(--muted)]">Strategie konnte nicht geladen werden.</p>
          )
        ) : null}
      </div>
      )}

      {activeView === "ziele" && (
      <div className="space-y-4">
        <ZieleWorkspacePanel
          key={searchParams.get("fokus") ?? "all"}
          targets={targets}
          strategies={goalGroups ?? strategies}
          focusTargetIds={focusSet}
          canManageTargets={canManageTargets}
          canPickOwner={permissionKeys.includes("people.view") || permissionKeys.includes("teams.manage")}
          canReadTasks={permissionKeys.includes("tasks.view")}
          canCreateTargetTasks={canCreateTargetTasks}
          orgEinheitFilterLabel={orgEinheitFilterLabel}
        />
      </div>
      )}
    </SceContextDirtyGuardProvider>
  );
}