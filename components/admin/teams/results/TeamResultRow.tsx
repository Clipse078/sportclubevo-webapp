"use client";

import { SceMatchCard } from "@/components/sporting-activity/SceMatchCard";
import { SceProgrammeActivityCardShell } from "@/components/sporting-activity/SceProgrammeActivityCardShell";
import type { TeamCockpitResult } from "@/lib/teams/team-cockpit-sporting-data";
import type { TenantFormatConfig } from "@/lib/tenant-runtime/formatters";
import ResultateDetailsAction from "@/components/admin/matchcenter/ResultateDetailsAction";
import { resolveTeamResultateDetailsNavigation } from "@/lib/matchcenter/resultate-details-navigation";

const LIST_ROW_CARD_CLASS = "border-0 bg-transparent p-0 shadow-none";

type Props = {
  result: TeamCockpitResult;
  formatConfig: TenantFormatConfig;
  spieldetailsTeamId: string | null;
  cockpitTeamId: string;
};

export default function TeamResultRow({
  result,
  formatConfig,
  spieldetailsTeamId,
  cockpitTeamId,
}: Props) {
  const resultateNavigation = resolveTeamResultateDetailsNavigation(
    result,
    spieldetailsTeamId,
    cockpitTeamId,
    { kind: "team-resultate", teamId: cockpitTeamId },
  );

  return (
    <SceProgrammeActivityCardShell
      density="STANDARD"
      testId={`team-result-shell-${result.eventId}`}
      data-side={result.side}
      data-perspective={result.resultPerspective}
    >
      <div className="min-w-0 w-full" data-testid={`team-result-${result.eventId}`} data-perspective={result.resultPerspective}>
        <SceMatchCard
          model={result.scePresentation}
          density="STANDARD"
          fmtCfg={formatConfig}
          linkToDetail={false}
          surface="list-row"
          listRowPresentation="programme-fixture"
          showResultContext
          className={LIST_ROW_CARD_CLASS}
          testId={`team-result-sce-match-${result.eventId}`}
        />
      </div>
      {resultateNavigation ? (
        <ResultateDetailsAction
          navigation={resultateNavigation}
          testId={`team-result-spieldetails-link-${result.eventId}`}
        />
      ) : null}
    </SceProgrammeActivityCardShell>
  );
}
