import TenantLogo from "@/components/admin/branding/TenantLogo";
import type { TournamentSpielplanViewModel } from "@/lib/tournaments/spielplan/types";

type Props = {
  model: TournamentSpielplanViewModel;
  dataTestId?: string;
};

/**
 * Print/PDF-oriented master Spielplan document (light, no app chrome).
 */
export default function SceTournamentSpielplanDocument({
  model,
  dataTestId = "sce-tournament-spielplan-document",
}: Props) {
  const { identity, pitches, matrixRows } = model;

  return (
    <article
      data-testid={dataTestId}
      className="mx-auto max-w-[1100px] min-w-0 bg-white px-4 py-6 text-neutral-900 [overflow-wrap:anywhere] sm:px-8 sm:py-10 print:px-6 print:py-8"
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
        <h1 className="text-2xl font-bold">{identity.title}</h1>
        <p className="text-sm text-neutral-700">{identity.dateLabel}</p>
        {identity.location ? <p className="text-sm text-neutral-700">{identity.location}</p> : null}
        {identity.organizerName ? (
          <p className="text-sm text-neutral-600">Veranstalter: {identity.organizerName}</p>
        ) : null}
        <p className="mt-2 text-sm font-semibold uppercase tracking-wide">Master-Spielplan</p>
      </header>

      <div
        role="region"
        aria-label="Master-Spielplan"
        tabIndex={0}
        className="max-w-full overflow-x-auto rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sce-primary)] print:overflow-visible print:rounded-none"
      >
        <table aria-label="Master-Spielplan" className="w-full border-collapse text-left text-sm tabular-nums print:table-fixed print:text-xs">
          <thead className="print:table-header-group">
            <tr>
              <th scope="col" className="sticky left-0 z-10 w-24 border print:static border-neutral-400 print:w-20 bg-neutral-100 px-2 py-1.5 text-xs uppercase">
                Zeit
              </th>
              {pitches.map((pitch) => (
                <th
                  key={pitch.pitchId}
                  scope="col"
                  className="min-w-36 border print:min-w-0 border-neutral-400 bg-neutral-100 px-2 py-1.5 text-xs uppercase"
                >
                  <span>{pitch.label}</span>
                  {pitch.formatHint ? (
                    <span className="mt-0.5 block text-[10px] font-normal normal-case">
                      {pitch.formatHint}
                    </span>
                  ) : null}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {matrixRows.map((row) => {
              if (row.kind === "ALL_PITCHES_BREAK") {
                return (
                  <tr key={row.rowId} className="print:break-inside-avoid">
                    <td
                      colSpan={pitches.length + 1}
                      className="border border-neutral-400 bg-neutral-100 px-2 py-2 text-center text-xs font-bold uppercase"
                    >
                      {row.timeLabel} · {row.label}
                    </td>
                  </tr>
                );
              }
              return (
                <tr key={row.rowId} className="print:break-inside-avoid">
                  <th scope="row" className="sticky left-0 z-10 border border-neutral-400 bg-white px-2 py-1.5 align-top font-normal print:static print:whitespace-normal">
                    <div className="whitespace-nowrap font-semibold print:whitespace-normal">{row.timeLabel}</div>
                    {row.roundTitle ? (
                      <div className="text-[10px] uppercase text-neutral-600">{row.roundTitle}</div>
                    ) : null}
                  </th>
                  {pitches.map((pitch) => {
                    const cell = row.cellsByPitchId[pitch.pitchId] ?? { kind: "EMPTY" as const };
                    let text = "—";
                    if (cell.kind === "FIXTURE") {
                      text = cell.pairingLabel;
                      if (cell.result) {
                        text += ` (${cell.result.scoreSideA}:${cell.result.scoreSideB})`;
                      }
                    } else if (cell.kind === "PITCH_BLOCKED") {
                      text = cell.label;
                    }
                    return (
                      <td key={pitch.pitchId} className="border border-neutral-400 px-2 py-1.5 align-top">
                        {text}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </article>
  );
}
