import type { ReactNode } from "react";
import type { CommunicationDeliveryDetailRow } from "@/lib/communication/analytics/communication-delivery-analytics-service";
import { SectionCard } from "@/components/ui/page";

type Props = {
  rows: CommunicationDeliveryDetailRow[];
};

const columns = ["Betroffene Person", "Zustell-Identität", "In-App", "Push", "E-Mail", "Hinweis"] as const;

function DeliveryCell({ label, children }: { label: typeof columns[number]; children: ReactNode }) {
  return (
    <td role="cell" className="block min-w-0 py-1.5 align-top tabular-nums first:font-semibold last:text-xs last:text-[var(--text-2)] @[52rem]/delivery:table-cell @[52rem]/delivery:py-3 @[52rem]/delivery:pr-3">
      <span aria-hidden="true" className="mb-0.5 block text-xs font-medium text-[var(--text-2)] @[52rem]/delivery:hidden">
        {label}
      </span>
      {children}
    </td>
  );
}

export default function CommunicationDeliveryDetailTable({ rows }: Props) {
  if (rows.length === 0) return null;

  return (
    <SectionCard title="Empfängerdetails (Zustellung)" className="mt-6 min-w-0">
      <div className="@container/delivery min-w-0">
        <table role="table" aria-label="Zustellübersicht" className="block w-full table-fixed text-left text-sm [overflow-wrap:anywhere] @[52rem]/delivery:table">
          <thead role="rowgroup" className="sr-only @[52rem]/delivery:not-sr-only @[52rem]/delivery:table-header-group">
            <tr role="row" className="border-b border-[var(--border)] text-[var(--text-2)]">
              {columns.map(label => (
                <th key={label} role="columnheader" scope="col" className="py-2 pr-4 font-medium">{label}</th>
              ))}
            </tr>
          </thead>
          <tbody role="rowgroup" className="block space-y-3 @[52rem]/delivery:table-row-group @[52rem]/delivery:space-y-0">
            {rows.map((row) => (
              <tr role="row" key={row.snapshotId} className="block rounded-xl border border-[var(--border)] p-3 @[52rem]/delivery:table-row @[52rem]/delivery:rounded-none @[52rem]/delivery:border-x-0 @[52rem]/delivery:border-t-0">
                <DeliveryCell label="Betroffene Person">{row.subjectLabel}</DeliveryCell>
                <DeliveryCell label="Zustell-Identität">
                  {row.deliveryIdentityLabel}
                  {row.viaGuardianSubstitution ? (
                    <span className="ml-1 text-xs text-[var(--text-2)]">(Jugendschutz)</span>
                  ) : null}
                </DeliveryCell>
                <DeliveryCell label="In-App">{row.inAppEngagement ?? "—"}</DeliveryCell>
                <DeliveryCell label="Push">{row.pushStatus ?? "—"}</DeliveryCell>
                <DeliveryCell label="E-Mail">{row.emailStatus ?? "—"}</DeliveryCell>
                <DeliveryCell label="Hinweis">
                  {row.emailSkipOrFailureReason ??
                    (row.pollResponded
                      ? "Umfrage beantwortet"
                      : row.requestClaimed
                        ? "Zusage"
                        : "—")}
                </DeliveryCell>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </SectionCard>
  );
}
