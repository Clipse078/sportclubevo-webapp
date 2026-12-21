import { ScePreviewPitchCanvas } from "@/components/sce/preview/ScePreviewPitchCanvas";
import TeamResultsView from "@/components/admin/teams/results/TeamResultsView";
import { createTeamCockpitResultFixture } from "@/lib/teams/team-cockpit-match-fixtures";

export const metadata = {
  title: "SCE Preview — Team Resultate",
  robots: { index: false, follow: false },
};

const FORMAT_CONFIG = { locale: "de-CH", timezone: "Europe/Zurich" };

export default function SceTeamResultsPreviewPage() {
  const results = [
    createTeamCockpitResultFixture({
      eventId: "preview-home-win",
      side: "HOME",
      scoreHome: 3,
      scoreAway: 1,
      resultPerspective: "WON",
    }),
    createTeamCockpitResultFixture({
      eventId: "preview-away-draw",
      side: "AWAY",
      scoreHome: 2,
      scoreAway: 2,
      resultPerspective: "DRAW",
      startAt: new Date("2026-08-10T16:00:00.000Z"),
    }),
  ];

  return (
    <ScePreviewPitchCanvas className="px-3 py-4 sm:p-6" testId="sce-preview-team-results">
    <div className="mx-auto max-w-3xl">
      <p className="mb-4 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3 text-sm leading-6 text-[var(--text-2)] [overflow-wrap:anywhere]">
        Integration preview — Team → Resultate (COMPACT `SceMatchCard` per row).
      </p>
      <TeamResultsView
        results={results}
        seasonName="2026/2027"
        formatConfig={FORMAT_CONFIG}
        spieldetailsTeamId="team-1"
        cockpitTeamId="team-1"
      />
    </div>
    </ScePreviewPitchCanvas>
  );
}
