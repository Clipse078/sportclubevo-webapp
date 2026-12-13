"use client";

import { useCallback, useState } from "react";
import { PersonAvatar } from "@/components/shared/PersonAvatar";
import { ApprovalSceIcon } from "@/components/icons/domain-sce-icon-components";
import { SectionCard } from "@/components/ui/page";
import type { TeamAttendanceOverview } from "@/lib/attendance/types";
import TeamAttendancePlayerDrawer from "./TeamAttendancePlayerDrawer";
import TeamAttendanceEventSheet from "./TeamAttendanceEventSheet";

type Props = {
  teamId: string;
  teamSeasonId: string;
  initialOverview: TeamAttendanceOverview;
  canManage: boolean;
};

export default function TeamAttendanceSection({
  teamId,
  teamSeasonId,
  initialOverview,
  canManage }: Props) {
  const [overview, setOverview] = useState(initialOverview);
  const [selectedPersonId, setSelectedPersonId] = useState<string | null>(null);
  const [eventSheetOpen, setEventSheetOpen] = useState(false);

  const refreshOverview = useCallback(async () => {
    const response = await fetch(
      `/api/teams/${teamId}/team-seasons/${teamSeasonId}/attendance`,
      { cache: "no-store" },
    );
    if (!response.ok) {
      return;
    }
    const data = (await response.json()) as TeamAttendanceOverview;
    setOverview(data);
  }, [teamId, teamSeasonId]);

  const selectedPlayer = overview.players.find((player) => player.personId === selectedPersonId) ?? null;

  return (
    <>
      <SectionCard
        title="Anwesenheit"
        className="max-sm:[&>div:first-child]:flex-col"
        description="Spieler auswählen, um einzelne Termine zu sehen."
        headerActions={
          canManage ? (
            <button
              type="button"
              onClick={() => setEventSheetOpen(true)}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs font-medium text-[var(--foreground)] transition hover:bg-[var(--surface-2)]"
              data-testid="team-attendance-record-button"
            >
              <ApprovalSceIcon className="h-3.5 w-3.5" />
              Anwesenheit erfassen
            </button>
          ) : null
        }
        noPadding
      >
        <div data-testid="team-attendance-section">
        {overview.players.length === 0 ? (
          <div className="px-4 py-6 text-sm text-[var(--muted)]">
            Kein Spielerkader für die aktuelle Saison vorhanden.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm max-lg:block max-lg:[&_tbody]:block" data-testid="team-attendance-table">
              <thead className="max-lg:sr-only">
                <tr className="border-b border-[var(--border)] bg-[var(--surface-2)]/60 text-left text-[11px] uppercase tracking-[0.04em] text-[var(--muted)]">
                  <th className="px-4 py-2.5 font-medium">Spieler</th>
                  <th className="px-3 py-2.5 font-medium text-right">Termine</th>
                  <th className="px-3 py-2.5 font-medium text-right">Anwesend</th>
                  <th className="px-3 py-2.5 font-medium text-right">Entschuldigt</th>
                  <th className="px-3 py-2.5 font-medium text-right">Abwesend</th>
                  <th className="px-3 py-2.5 font-medium text-right">Verletzt</th>
                  <th className="px-4 py-2.5 font-medium text-right">Quote</th>
                </tr>
              </thead>
              <tbody>
                {overview.players.map((player) => (
                  <tr
                    key={player.personId}
                    className="max-lg:grid max-lg:grid-cols-2 max-lg:gap-2 max-lg:p-4 border-b border-[var(--border)]/70 transition hover:bg-[var(--surface-2)]/40"
                  >
                    <th scope="row" className="text-left max-lg:col-span-2 lg:px-4 lg:py-2.5">
                      <button
                        type="button"
                        onClick={() => setSelectedPersonId(player.personId)}
                        className="inline-flex min-h-11 min-w-0 max-w-full items-center gap-2 text-left text-[var(--foreground)] hover:text-[var(--sce-primary)]"
                        data-testid={`team-attendance-player-${player.personId}`}
                      >
                        <PersonAvatar name={player.displayName} />
                        <span className="[overflow-wrap:anywhere] font-medium">
                          {player.shirtNumber != null ? `#${player.shirtNumber} ` : ""}
                          {player.displayName}
                        </span>
                      </button>
                    </th>
                    {[
                      ["Termine", player.eventCount],
                      ["Anwesend", player.counts.present],
                      ["Entschuldigt", player.counts.excused],
                      ["Abwesend", player.counts.absent],
                      ["Verletzt", player.counts.injured],
                      ["Quote", player.percentageLabel],
                    ].map(([label, value]) => (
                      <td key={label} className="text-right tabular-nums last:font-semibold max-lg:flex max-lg:flex-wrap max-lg:items-center max-lg:justify-between max-lg:gap-1 max-lg:rounded-lg max-lg:bg-[var(--surface-2)] max-lg:p-2 lg:px-3 lg:py-2.5">
                        <span aria-hidden className="text-xs text-[var(--muted)] lg:hidden">{label}</span>
                        <span>{value}</span>
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        </div>
      </SectionCard>

      <TeamAttendancePlayerDrawer
        open={selectedPersonId !== null}
        onClose={() => setSelectedPersonId(null)}
        teamId={teamId}
        teamSeasonId={teamSeasonId}
        player={selectedPlayer}
      />

      <TeamAttendanceEventSheet
        open={eventSheetOpen}
        onClose={() => setEventSheetOpen(false)}
        teamId={teamId}
        teamSeasonId={teamSeasonId}
        onSaved={refreshOverview}
      />
    </>
  );
}
