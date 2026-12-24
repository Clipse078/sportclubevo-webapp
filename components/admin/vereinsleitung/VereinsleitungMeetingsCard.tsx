import { sceStatusTone } from "@/lib/design-system/status-tone";
import Link from "@/components/sce/navigation/IntentLink";
import { VEREINSLEITUNG_INNER_ROW_CLASS, VEREINSLEITUNG_SECONDARY_CHROME_LINK, VEREINSLEITUNG_PANEL_CLASS } from "@/components/admin/vereinsleitung/vereinsleitungSurfaceStyles";
import { ProductDomainSceIcon } from "@/components/icons/ProductDomainSceIcon";
import { CalendarDays, ChevronRight } from "lucide-react";
import type { MeetingCardItem } from "@/lib/meetings/queries";

type VereinsleitungMeetingsCardProps = {
  meetings?: MeetingCardItem[];
};

const STATUS_LABELS: Record<string, string> = { PLANNED: "Geplant", COMPLETED: "Abgeschlossen", CANCELLED: "Abgesagt" };

function formatSwissDate(date: Date) {
  return new Intl.DateTimeFormat("de-CH", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(date));
}


export default function VereinsleitungMeetingsCard({ meetings = [] }: VereinsleitungMeetingsCardProps) {
  const hasRealData = meetings.length > 0;

  return (
    <section className={VEREINSLEITUNG_PANEL_CLASS}>
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold tracking-tight text-[var(--foreground)]">
          Sitzungen
        </h2>
        <Link href="/vereinsleitung/meetings" className={VEREINSLEITUNG_SECONDARY_CHROME_LINK}>
          Alle Sitzungen
        </Link>
      </div>

      <div className="mt-4 space-y-3">
        {hasRealData
          ? meetings.map((m) => (
              <Link key={m.id} href={`/vereinsleitung/meetings/${m.slug}`}
                className={VEREINSLEITUNG_INNER_ROW_CLASS}>
                <div className="min-w-0">
                  <p className="[overflow-wrap:anywhere] text-sm font-semibold text-[var(--foreground)]">{m.title}</p>
                  <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-[var(--text-2)]">
                    <CalendarDays className="h-3.5 w-3.5 shrink-0" />
                    {formatSwissDate(m.meetingDate)}
                    {m.attendeeCount ? <><ProductDomainSceIcon name="people" size={12} className="h-3.5 w-3.5 shrink-0 ml-1" />{m.attendeeCount}</> : null}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <span data-sce-status-tone={sceStatusTone(STATUS_LABELS[m.status] ?? m.status)} className="rounded-full border border-[var(--border)] bg-[var(--surface-2)] px-2 py-0.5 text-xs font-semibold text-[var(--text-2)]">{STATUS_LABELS[m.status] ?? m.status}</span>
                  <ChevronRight className="h-4 w-4 text-[var(--muted)]" />
                </div>
              </Link>
            ))
          : <p className="text-sm text-[var(--text-2)]">Keine sichtbaren Sitzungen.</p>}
      </div>
    </section>
  );
}
