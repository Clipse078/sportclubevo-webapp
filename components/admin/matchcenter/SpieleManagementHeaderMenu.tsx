import Link from "next/link";
import { CalendarDays, CalendarClock } from "lucide-react";
import type { ReactNode } from "react";

type Props = {
  canManage: boolean;
  canReviewMoves?: boolean;
  wochenplanerHref: string;
  activityCreateTrigger?: ReactNode;
};

export default function SpieleManagementHeaderMenu({
  canManage,
  canReviewMoves = false,
  wochenplanerHref,
  activityCreateTrigger = null,
}: Props) {
  const action = "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-sm font-medium hover:bg-[var(--surface-2)] focus-visible:ring-2 focus-visible:ring-[var(--sce-primary)]";
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      {canManage && activityCreateTrigger ? activityCreateTrigger : null}
      <Link href={wochenplanerHref} prefetch={false} className={action} data-testid="spiele-open-wochenplaner">
        <CalendarDays size={16} aria-hidden />
        Wochenplaner
      </Link>
      {canReviewMoves && (
        <Link href="/dashboard/spielbetrieb/anfragen" prefetch={false} className={action} aria-label="Verschiebungsanfragen">
          <CalendarClock size={16} aria-hidden />
          Anfragen
        </Link>
      )}
    </div>
  );
}
