import { sceStatusTone } from "@/lib/design-system/status-tone";
import { prisma } from "@/lib/db/prisma";

function getStatusClasses(status: string) {
  switch (status) {
    case "COMPLETED":
      return "border-emerald-200 bg-emerald-50 text-emerald-700";
    case "FAILED":
      return "border-red-200 bg-red-50 text-red-700";
    case "RUNNING":
      return "border-blue-200 bg-blue-50 text-blue-700";
    case "PENDING":
      return "border-amber-200 bg-amber-50 text-amber-700";
    default:
      return "border-[var(--border)] bg-[var(--surface-2)] text-[var(--text-2)]";
  }
}

function formatDateTime(value: Date | null) {
  if (!value) {
    return "—";
  }

  return new Date(value).toLocaleString("de-CH", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default async function EventImportRunsTable() {
  const runs = await prisma.eventImportRun.findMany({
    orderBy: { createdAt: "desc" },
    take: 12,
  });

  return (
    <div className="min-w-0 rounded-[18px] border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm sm:p-6">
      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div>
          <h2 className="text-lg font-semibold text-[var(--foreground)]">Letzte Event-Importe</h2>
          <p className="mt-3 max-w-3xl text-sm leading-6 text-[var(--text-2)]">
            Übersicht über abgeschlossene, laufende oder fehlgeschlagene Imports inklusive Dateiname und Mengen.
          </p>
        </div>
      </div>

      {runs.length === 0 ? (
        <div className="fca-status-box fca-status-box-muted mt-6">
          Noch keine Event-Imports vorhanden.
        </div>
      ) : (
        <div role="region" aria-label="Importverlauf" tabIndex={0} className="mt-6 overflow-x-auto focus-visible:outline-2 focus-visible:outline-[var(--sce-primary)] rounded-[18px] border border-[var(--border)]">
          <table className="w-full min-w-[48rem] text-left tabular-nums [&_td]:align-top">
            <thead className="bg-[var(--surface-2)]">
              <tr className="border-b border-[var(--border)] text-xs font-semibold text-[var(--text-2)]">
                <th scope="col" className="px-4 py-3">Zeitpunkt</th>
                <th scope="col" className="px-4 py-3">Datei</th>
                <th scope="col" className="px-4 py-3">Status</th>
                <th scope="col" className="px-4 py-3">Erkannt</th>
                <th scope="col" className="px-4 py-3">Erstellt</th>
                <th scope="col" className="px-4 py-3">Fehler</th>
              </tr>
            </thead>
            <tbody>
              {runs.map((run) => (
                <tr key={run.id} className="border-b border-[var(--border)] bg-white last:border-b-0">
                  <td className="px-4 py-3 text-sm text-[var(--text-2)]">
                    {formatDateTime(run.createdAt)}
                  </td>

                  <td className="min-w-40 max-w-64 px-4 py-3 [overflow-wrap:anywhere]">
                    <div className="text-sm font-semibold text-[var(--foreground)]">
                      {run.fileName ?? "—"}
                    </div>
                    <div className="mt-1 text-xs text-[var(--text-2)]">
                      Batch: {run.importBatchKey}
                    </div>
                  </td>

                  <td className="px-4 py-3">
                    <span data-sce-status-tone={sceStatusTone(run.status)} className={"inline-flex rounded-full border px-3 py-1 text-xs font-semibold " + getStatusClasses(run.status)}>
                      {run.status}
                    </span>
                  </td>

                  <td className="px-4 py-3 text-sm text-[var(--text-2)]">{run.rowsDetected}</td>
                  <td className="px-4 py-3 text-sm text-[var(--text-2)]">{run.rowsCreated}</td>

                  <td className="px-4 py-3 text-sm text-[var(--text-2)]">
                    {run.errorMessage ? (
                      <span className="block min-w-36 max-w-72 text-red-700 [overflow-wrap:anywhere]">{run.errorMessage}</span>
                    ) : (
                      "—"
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}