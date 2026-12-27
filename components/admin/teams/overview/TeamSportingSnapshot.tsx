import type {
  TeamCockpitMatch,
  TeamCockpitResult,
  TeamCockpitStandings,
} from "@/lib/teams/team-cockpit-sporting-data";
import type { TenantFormatConfig } from "@/lib/tenant-runtime/formatters";
import TeamNextMatchSummary from "./TeamNextMatchSummary";
import TeamLatestResultSummary from "./TeamLatestResultSummary";
import TeamStandingsSummary from "./TeamStandingsSummary";

type Props = {
  teamId: string;
  nextMatch: TeamCockpitMatch | null;
  latestResult: TeamCockpitResult | null;
  standings: TeamCockpitStandings | null;
  showStandings?: boolean;
  formatConfig: TenantFormatConfig;
};

export default function TeamSportingSnapshot({
  teamId,
  nextMatch,
  latestResult,
  standings,
  showStandings = true,
  formatConfig,
}: Props) {
  return (
    <section
      aria-label="Sportlicher Überblick"
      data-testid="team-sporting-snapshot"
      className="overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-sm"
    >
      <div className={`grid divide-y divide-[var(--border)] lg:divide-x lg:divide-y-0 ${showStandings ? "lg:grid-cols-[1fr_1fr_0.72fr]" : "lg:grid-cols-2"}`}>
        <TeamNextMatchSummary
          teamId={teamId}
          match={nextMatch}
          formatConfig={formatConfig}
        />
        <TeamLatestResultSummary
          teamId={teamId}
          result={latestResult}
          formatConfig={formatConfig}
        />
        {showStandings && <TeamStandingsSummary teamId={teamId} standings={standings} />}
      </div>
    </section>
  );
}
