import type { TeamCockpitStandingsRow } from "@/lib/teams/team-cockpit-sporting-data";
import SportingTeamLogo from "@/components/shared/SportingTeamLogo";
import {
  formatStandingsGoalDifference,
  formatStandingsGoals,
  formatStandingsPenaltyPoints,
  formatStandingsRecord,
} from "./team-standings-formatters";

type Props = {
  row: TeamCockpitStandingsRow;
};

function resolveTeamDisplayName(row: TeamCockpitStandingsRow): string {
  return row.shortName?.trim() || row.teamName;
}

export default function TeamStandingsRow({ row }: Props) {
  const teamName = resolveTeamDisplayName(row);
  const penaltyNote = formatStandingsPenaltyPoints(row.penaltyPoints);
  const rowClassName = row.isCurrentTeam
    ? "bg-[var(--sce-primary)]/5 shadow-[inset_3px_0_var(--sce-primary)]"
    : undefined;

  return (
    <tr
      className={rowClassName}
      data-testid={`team-standings-row-${row.position}`}
      data-current-team={row.isCurrentTeam ? "true" : "false"}
      aria-current={row.isCurrentTeam ? "true" : undefined}
    >
      <td className="w-10 px-1.5 py-3 sm:px-3 text-sm tabular-nums text-[var(--text-2)]">
        <span className={row.isCurrentTeam ? "font-semibold text-[var(--foreground)]" : undefined}>
          {row.position}
        </span>
      </td>

      <th scope="row" className="min-w-0 px-1.5 py-3 font-normal sm:px-3 [overflow-wrap:anywhere]">
        <div className="flex min-w-0 items-start gap-2">
          <SportingTeamLogo logoUrl={row.logoUrl} size="sm" />
          <div className="min-w-0 space-y-1">
            <div className="flex min-w-0 flex-wrap items-center gap-1.5">
              <p
                className={
                  row.isCurrentTeam
                    ? "min-w-0 text-sm [overflow-wrap:anywhere] font-semibold text-[var(--foreground)]"
                    : "min-w-0 text-sm [overflow-wrap:anywhere] text-[var(--foreground)]"
                }
                data-testid={`team-standings-team-${row.position}`}
              >
                {teamName}
              </p>
              {row.isCurrentTeam ? (
                <span
                  className="max-w-full rounded-full bg-[var(--surface)] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.04em] text-[var(--text-2)]"
                  data-testid={`team-standings-current-label-${row.position}`}
                >
                  Unser Team
                </span>
              ) : null}
            </div>
            <p
              className="text-xs text-[var(--text-2)] lg:hidden"
              data-testid={`team-standings-mobile-meta-${row.position}`}
            >
              <span className="sr-only">Siege, Unentschieden, Niederlagen </span>{formatStandingsRecord(row)} ·{" "}
              <span className="sm:hidden">Tore {formatStandingsGoals(row.goalsFor, row.goalsAgainst)} · </span>
              {formatStandingsGoalDifference(row.goalDifference)}
            </p>
          </div>
        </div>
      </th>

      <td className="px-1.5 py-3 sm:px-3 text-right text-sm tabular-nums text-[var(--text-2)]">
        {row.played}
      </td>
      <td className="hidden px-1.5 py-3 sm:px-3 text-right text-sm tabular-nums text-[var(--text-2)] lg:table-cell">
        {row.won}
      </td>
      <td className="hidden px-1.5 py-3 sm:px-3 text-right text-sm tabular-nums text-[var(--text-2)] lg:table-cell">
        {row.drawn}
      </td>
      <td className="hidden px-1.5 py-3 sm:px-3 text-right text-sm tabular-nums text-[var(--text-2)] lg:table-cell">
        {row.lost}
      </td>
      <td className="hidden sm:table-cell px-1.5 py-3 sm:px-3 text-right text-sm tabular-nums text-[var(--text-2)]">
        {formatStandingsGoals(row.goalsFor, row.goalsAgainst)}
      </td>
      <td className="hidden px-1.5 py-3 sm:px-3 text-right text-sm tabular-nums text-[var(--text-2)] lg:table-cell">
        {formatStandingsGoalDifference(row.goalDifference)}
      </td>
      <td className="px-1.5 py-3 sm:px-3 text-right text-sm tabular-nums">
        <div className="space-y-0.5">
          <p
            className={
              row.isCurrentTeam
                ? "font-semibold text-[var(--foreground)]"
                : "font-medium text-[var(--foreground)]"
            }
            data-testid={`team-standings-points-${row.position}`}
          >
            {row.points}
          </p>
          {penaltyNote ? (
            <p
              className="text-[11px] text-[var(--text-2)] [overflow-wrap:anywhere]"
              title={penaltyNote}
              data-testid={`team-standings-penalty-${row.position}`}
            >
              {penaltyNote}
            </p>
          ) : null}
        </div>
      </td>
    </tr>
  );
}
