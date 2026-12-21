import type { TournamentSpielplanTeamPlan, TournamentSpielplanViewModel } from "@/lib/tournaments/spielplan/types";

type Props = {
  model: TournamentSpielplanViewModel;
  teamPlan: TournamentSpielplanTeamPlan;
  dataTestId?: string;
};

export default function SceTournamentTeamSpielplanDocument({
  model,
  teamPlan,
  dataTestId = "sce-tournament-team-spielplan-document",
}: Props) {
  const { identity } = model;

  return (
    <article
      data-testid={dataTestId}
      className="mx-auto max-w-[640px] min-w-0 bg-white px-4 py-6 text-neutral-900 [overflow-wrap:anywhere] sm:px-8 sm:py-10 print:px-6 print:py-8"
    >
      <header className="mb-5 space-y-1 border-b border-neutral-300 pb-4 print:break-after-avoid">
        {identity.tenantName ? (
          <p className="text-xs font-semibold uppercase tracking-widest text-[var(--sce-primary,#a3501a)] print:text-neutral-700">
            {identity.tenantName}
          </p>
        ) : null}
        <h1 className="text-xl font-bold">{identity.title}</h1>
        <p className="text-sm text-neutral-700">{identity.dateLabel}</p>
        <h2 className="mt-3 text-lg font-semibold">{teamPlan.displayName}</h2>
        <p className="text-sm font-semibold uppercase tracking-wide text-neutral-600">
          Team-Spielplan
        </p>
      </header>
      <ol className="space-y-3 text-sm tabular-nums print:space-y-2">
        {teamPlan.entries.map((entry, index) => {
          if (entry.kind === "BREAK") {
            return (
              <li
                key={`b-${index}`}
                className="rounded-xl border border-dashed border-neutral-400 px-4 py-3 font-medium print:break-inside-avoid print:rounded-none print:py-2"
              >
                {entry.label} · {entry.timeLabel}
              </li>
            );
          }
          return (
            <li key={entry.fixtureId} className="space-y-1 rounded-xl border border-neutral-300 px-4 py-3 print:break-inside-avoid print:rounded-none print:py-2">
              <div className="text-base font-bold print:text-sm">{entry.timeLabel}</div>
              <div className="text-xs font-medium text-neutral-700">{entry.pitchLabel}</div>
              <div>
                vs {entry.opponentLabel}
                {entry.scoreLabel ? ` · ${entry.scoreLabel}` : ""}
              </div>
            </li>
          );
        })}
      </ol>
    </article>
  );
}
