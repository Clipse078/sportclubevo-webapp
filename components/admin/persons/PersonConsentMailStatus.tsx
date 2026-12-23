import type { PersonConsentMailStatus as Status } from "@/lib/consent/person-mail-status";

const statusLabels = {
  sent: "Gesendet",
  "not-sent": "Nicht gesendet",
  uncertain: "Versand unklar",
  unavailable: "Status nicht verfügbar",
} satisfies Record<Status["kind"], string>;

function swissTimestamp(date: Date) {
  return new Intl.DateTimeFormat("de-CH", {
    timeZone: "Europe/Zurich", day: "2-digit", month: "2-digit", year: "numeric",
    hour: "2-digit", minute: "2-digit", second: "2-digit", timeZoneName: "short",
  }).format(date);
}

/** A read-only receipt in the persistent person header, distinct from consent. */
export function PersonConsentMailStatus({ status }: { status: Status }) {
  return (
    <div aria-label="Datenschutz-Mail" className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--muted)]">
      <span className={`inline-flex max-w-full rounded-full border px-2.5 py-1 font-semibold ${
        status.kind === "sent" ? "border-emerald-200 bg-emerald-50 text-emerald-900"
          : status.kind === "uncertain" ? "border-amber-200 bg-amber-50 text-amber-900"
          : "border-[var(--border)] bg-[var(--surface)] text-[var(--muted)]"
      }`}>
        Datenschutz-Mail · {statusLabels[status.kind]}
      </span>
      {status.kind === "sent" && (
        <>
          <span className="min-w-0">
            Zuletzt: {status.sentAt
              ? <time dateTime={status.sentAt.toISOString()}>{swissTimestamp(status.sentAt)}</time>
              : "Zeitpunkt nicht erfasst"}
          </span>
          {status.recipientState !== "restricted" && (
            <span className="min-w-0 [overflow-wrap:anywhere]">
              An: {status.recipient ?? (status.recipientState === "legacy" ? "Versandadresse nicht historisch erfasst" : "Versandadresse nicht verfügbar")}
            </span>
          )}
          {status.uncertain && <span>Weitere Versandversuche nicht bestätigt</span>}
        </>
      )}
      {status.kind === "uncertain" && <span>Kein bestätigter Versand</span>}
    </div>
  );
}
