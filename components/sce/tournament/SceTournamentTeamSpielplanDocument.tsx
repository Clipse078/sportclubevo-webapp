import TenantLogo from "@/components/admin/branding/TenantLogo";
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
          <div className="mb-4 flex min-w-0 items-center gap-3 print:mb-2">
            <TenantLogo variant="header-crest" logoUrl={identity.tenantLogoUrl}
              displayName={identity.tenantName} alt="" size={44} className="shrink-0" />
            <p className="min-w-0 text-base font-bold leading-tight text-[var(--sce-primary,#a3501a)] print:text-neutral-800">
              {identity.tenantName}
            </p>
          </div>
        ) : null}
        <h1 className="text-xl font-bold">{identity.title}</h1>
        <p className="text-sm text-neutral-700">{identity.dateLabel}</p>
        {identity.location ? <p className="text-sm text-neutral-700">{identity.location}</p> : null}
        <h2 className="mt-3 text-xl font-bold">{teamPlan.displayName}</h2>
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
            <li key={entry.fixtureId} className="grid items-baseline gap-x-4 gap-y-1 rounded-xl border border-neutral-300 px-4 py-3 sm:grid-cols-[7rem_minmax(0,1fr)] print:grid-cols-[7rem_minmax(0,1fr)] print:break-inside-avoid print:rounded-none print:py-2">
              <div className="text-base font-bold print:text-sm">{entry.timeLabel}</div>
              <div className="text-sm font-medium text-neutral-700 sm:col-start-1 print:col-start-1">{entry.pitchLabel}</div>
              <div className="font-semibold sm:col-start-2 sm:row-start-1 sm:row-span-2 sm:self-center print:col-start-2 print:row-start-1 print:row-span-2 print:self-center">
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
