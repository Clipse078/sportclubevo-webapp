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
      className="mx-auto min-w-0 max-w-lg space-y-4 rounded-[18px] border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm [overflow-wrap:anywhere] sm:p-6"
      data-testid="sfv-spieldetails-access-denied"
      data-sfv-spieldetails-access-reason={reason}
    >
      <h1 className="text-lg font-semibold text-[var(--foreground)]">Spieldetails nicht verfügbar</h1>
      <p className="text-sm leading-relaxed text-[var(--text-2)]">{message}</p>
      <Link
        href={backHref}
        className="inline-flex min-h-11 items-center rounded-xl border border-[var(--border)] px-4 text-sm font-semibold text-[var(--sce-primary)] underline-offset-2 hover:underline"
        data-testid="sfv-spieldetails-back-link"
      >
        Zurück zu Resultate
      </Link>
    </div>
  );
}