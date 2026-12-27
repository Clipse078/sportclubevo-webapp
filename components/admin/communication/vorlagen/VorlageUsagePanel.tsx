import Link from "next/link";
import type { TemplateUsageSummary } from "@/lib/communication/templates/template-usage-references";
import { platformCommunicationUsageStatusLabel } from "@/lib/communication/usage-reference-display";

type Props = {
  usage: TemplateUsageSummary;
};

export default function VorlageUsagePanel({ usage }: Props) {
  return (
    <section aria-labelledby="vorlage-usage-heading" className="space-y-3">
      <h2 id="vorlage-usage-heading" className="text-base font-semibold text-[var(--foreground)]">
        Verwendet in
      </h2>
      {usage.totalCount === 0 ? (
        <p className="text-sm text-[var(--text-2)]">
          Keine für Sie sichtbaren Verwendungen mit gespeicherter Vorlagen-Referenz.
        </p>
      ) : (
        <>
          <p className="text-sm text-[var(--text-2)]">
            {usage.totalCount === 1
              ? "1 sichtbare Kommunikation mit gespeicherter Vorlagen-Referenz"
              : `${usage.totalCount} sichtbare Kommunikationen mit gespeicherter Vorlagen-Referenz`}
            {usage.truncated ? " (Auszug)" : ""}
          </p>
          <ul className="divide-y divide-[var(--border)] rounded-lg border border-[var(--border)]">
            {usage.references.map((ref) => (
              <li key={ref.id} className="px-4 py-3 text-sm">
                <Link href={ref.href} className="font-medium text-[var(--sce-primary)] hover:underline">
                  {ref.label}
                </Link>
                <span className="mt-1 block text-xs text-[var(--text-2)]">
                  Status: {platformCommunicationUsageStatusLabel(ref.kind, ref.status)}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
