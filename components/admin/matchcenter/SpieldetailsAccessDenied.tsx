import Link from "next/link";
import type { SfvSpieldetailsAccessDeniedReason } from "@/lib/matchcenter/sfv-spieldetails-service";

type Props = {
  reason: SfvSpieldetailsAccessDeniedReason;
  message: string;
  backHref: string;
};

export default function SpieldetailsAccessDenied({ reason, message, backHref }: Props) {
  return (
    <div
      className="mx-auto max-w-lg space-y-4 rounded-xl border border-[var(--border)]/70 bg-[var(--surface-1)] p-6"
      data-testid="sfv-spieldetails-access-denied"
      data-sfv-spieldetails-access-reason={reason}
    >
      <h1 className="text-lg font-semibold text-[var(--foreground)]">Spieldetails nicht verfügbar</h1>
      <p className="text-sm text-[var(--muted)]">{message}</p>
      <Link
        href={backHref}
        className="inline-flex text-sm font-medium text-[var(--sce-primary)] underline-offset-2 hover:underline"
        data-testid="sfv-spieldetails-back-link"
      >
        Zurück zu Resultate
      </Link>
    </div>
  );
}