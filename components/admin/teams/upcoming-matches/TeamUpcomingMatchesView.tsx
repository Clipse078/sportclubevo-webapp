import type { TeamCockpitMatch } from "@/lib/teams/team-cockpit-sporting-data";
import type { TenantFormatConfig } from "@/lib/tenant-runtime/formatters";
import {
  SCE_ACTIVITY_CARD_LIST_ITEM_CLASS,
  sceActivityCardListOlProps,
} from "@/lib/sporting-activity-presentation/canonical/activity-card-full-width-list-contract";
import TeamUpcomingMatchRow from "./TeamUpcomingMatchRow";

type Props = {
  matches: TeamCockpitMatch[];
  seasonName: string | null;
  formatConfig: TenantFormatConfig;
};

export default function TeamUpcomingMatchesView({
  matches,
  seasonName,
  formatConfig,
}: Props) {
  return (
    <div className="min-w-0 space-y-5" data-testid="team-upcoming-matches-view">
      <header className="space-y-1 [overflow-wrap:anywhere]">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-lg font-semibold text-[var(--foreground)]">Nächste Spiele</h2>
          {matches.length > 0 && (
            <span className="rounded-full bg-[var(--surface-2)] px-2.5 py-1 text-sm font-semibold tabular-nums text-[var(--text-2)]">
              {matches.length} {matches.length === 1 ? "Spiel" : "Spiele"}
            </span>
          )}
        </div>
        {seasonName ? (
          <p className="text-sm text-[var(--muted)]">
            Geplante Spiele der aktuellen Saison ({seasonName}).
          </p>
        ) : null}
      </header>

      {matches.length === 0 ? (
        <div
          className="rounded-xl border border-dashed border-[var(--border)] bg-[var(--surface)] px-4 py-6 text-center [overflow-wrap:anywhere]"
          data-testid="team-upcoming-matches-empty"
        >
          <p className="text-sm text-[var(--muted)]">
            {seasonName
              ? `Keine nächsten Spiele für ${seasonName} geplant.`
              : "Keine nächsten Spiele geplant."}
          </p>
        </div>
      ) : (
        <ol {...sceActivityCardListOlProps()} data-testid="team-upcoming-matches-list">
          {matches.map((match) => (
            <li key={match.eventId} className={SCE_ACTIVITY_CARD_LIST_ITEM_CLASS}>
              <TeamUpcomingMatchRow match={match} formatConfig={formatConfig} />
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
