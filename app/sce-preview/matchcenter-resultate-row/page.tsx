"use client";

import { ScePreviewPitchCanvas } from "@/components/sce/preview/ScePreviewPitchCanvas";
import SpieleManagementResultRow from "@/components/admin/matchcenter/SpieleManagementResultRow";
import { createSceMatchCardFixtureMatch } from "@/components/sporting-activity/__fixtures__/sce-match-card-fixtures";

export default function SceMatchcenterResultateRowPreviewPage() {
  const match = createSceMatchCardFixtureMatch({
    id: "preview-matchcenter-result",
    status: "COMPLETED",
    scoreHome: 2,
    scoreAway: 1,
    competitionLabel: "2. Liga – Meisterschaft",
  });

  return (
    <ScePreviewPitchCanvas className="px-3 py-4 sm:p-6" testId="sce-preview-matchcenter-result-row">
      <div className="mx-auto max-w-5xl">
        <p className="mb-4 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3 text-sm leading-6 text-[var(--text-2)] [overflow-wrap:anywhere]">
          Integration preview — Matchcenter Resultate row (STANDARD `SceMatchCard`).
        </p>
        <SpieleManagementResultRow
          match={match}
          locale="de-CH"
          timezone="Europe/Zurich"
          tenantClubName="FC Allschwil"
          canManage={false}
          spieldetailsTeamId="team-1"
          resultateMonthParam="2026-11"
        />
      </div>
    </ScePreviewPitchCanvas>
  );
}
