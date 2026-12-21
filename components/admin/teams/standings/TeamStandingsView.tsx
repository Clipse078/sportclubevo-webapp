import type { TeamCockpitStandings } from "@/lib/teams/team-cockpit-sporting-data";
import { formatTeamCompetitionContextLine } from "@/lib/teams/team-competition-display";
import TeamStandingsRow from "./TeamStandingsRow";

type Props = {
  standings: TeamCockpitStandings | null;
  hasProviderMapping: boolean;
};

export default function TeamStandingsView({ standings, hasProviderMapping }: Props) {
  const competitionContext = standings
    ? formatTeamCompetitionContextLine(standings.competition)
    : null;

  return (
    <div className="min-w-0 space-y-5" data-testid="team-standings-view">
      <header className="space-y-1 [overflow-wrap:anywhere]">
        <h2 className="text-lg font-semibold text-[var(--foreground)]">Rangliste</h2>
        {competitionContext ? (
          <p
            className="text-sm text-[var(--muted)]"
            data-testid="team-standings-competition-context"
          >
            {competitionContext}
          </p>
        ) : null}
      </header>

      {!hasProviderMapping ? (
        <div
          className="rounded-lg border border-[var(--border)] bg-[var(--surface-2)]/80 px-4 py-3"
          data-testid="team-standings-no-mapping"
        >
          <p className="text-sm text-[var(--muted)]">
            Für dieses Team ist keine Rangliste verfügbar.
          </p>
        </div>
      ) : standings == null || standings.rows.length === 0 ? (
        <div
          className="rounded-lg border border-[var(--border)] bg-[var(--surface-2)]/80 px-4 py-3"
          data-testid="team-standings-unavailable"
        >
          <p className="text-sm text-[var(--muted)]">Rangliste derzeit nicht verfügbar.</p>
        </div>
      ) : (
        <div
          className="overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)]"
          data-testid="team-standings-table-wrapper"
        >
          <div className="overflow-x-auto focus-visible:outline-2 focus-visible:-outline-offset-2" tabIndex={0} role="region" aria-label="Rangliste nach Team">
            <table
              aria-label="Rangliste"
              className="w-full min-w-full table-fixed border-collapse text-left lg:table-auto"
              data-testid="team-standings-table"
            >
              <thead className="border-b border-[var(--border)] bg-[var(--surface-2)]/40">
                <tr>
                  <th
                    scope="col"
                    className="w-10 px-1.5 py-3 text-xs sm:px-3 font-semibold uppercase tracking-[0.04em] text-[var(--muted)]"
                    title="Position" aria-label="Position"
                  >
                    Pos.
                  </th>
                  <th
                    scope="col"
                    className="px-1.5 py-3 text-xs sm:px-3 font-semibold uppercase tracking-[0.04em] text-[var(--muted)]"
                  >
                    Team
                  </th>
                  <th
                    scope="col"
                    className="w-9 sm:w-14 lg:w-auto px-1.5 py-3 text-right text-xs sm:px-3 font-semibold uppercase tracking-[0.04em] text-[var(--muted)]"
                    title="Spiele" aria-label="Spiele"
                  >
                    Sp.
                  </th>
                  <th
                    scope="col"
                    className="hidden px-1.5 py-3 text-right text-xs sm:px-3 font-semibold uppercase tracking-[0.04em] text-[var(--muted)] lg:table-cell"
                    title="Siege" aria-label="Siege"
                  >
                    S
                  </th>
                  <th
                    scope="col"
                    className="hidden px-1.5 py-3 text-right text-xs sm:px-3 font-semibold uppercase tracking-[0.04em] text-[var(--muted)] lg:table-cell"
                    title="Unentschieden" aria-label="Unentschieden"
                  >
                    U
                  </th>
                  <th
                    scope="col"
                    className="hidden px-1.5 py-3 text-right text-xs sm:px-3 font-semibold uppercase tracking-[0.04em] text-[var(--muted)] lg:table-cell"
                    title="Niederlagen" aria-label="Niederlagen"
                  >
                    N
                  </th>
                  <th
                    scope="col"
                    className="hidden sm:table-cell sm:w-20 lg:w-auto px-1.5 py-3 text-right text-xs sm:px-3 font-semibold uppercase tracking-[0.04em] text-[var(--muted)]"
                    title="Tore"
                  >
                    Tore
                  </th>
                  <th
                    scope="col"
                    className="hidden px-1.5 py-3 text-right text-xs sm:px-3 font-semibold uppercase tracking-[0.04em] text-[var(--muted)] lg:table-cell"
                    title="Tordifferenz" aria-label="Tordifferenz"
                  >
                    +/-
                  </th>
                  <th
                    scope="col"
                    className="w-14 sm:w-20 lg:w-auto px-1.5 py-3 text-right text-xs sm:px-3 font-semibold uppercase tracking-[0.04em] text-[var(--muted)]"
                    title="Punkte" aria-label="Punkte"
                  >
                    Pkt.
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {standings.rows.map((row) => (
                  <TeamStandingsRow key={`${row.position}-${row.teamName}`} row={row} />
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
