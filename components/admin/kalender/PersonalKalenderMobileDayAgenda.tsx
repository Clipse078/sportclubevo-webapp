"use client";

import { format } from "date-fns";
import { de } from "date-fns/locale";
import { useTranslations } from "next-intl";
import { CalendarRow } from "./CalendarDayEvents";
import type { TenantFormatConfig } from "@/lib/tenant-runtime/formatters";
import type { ClubIdentity } from "@/lib/sporting-activity-design/club-identity";
import { buildPersonalCalendarMicroEntry } from "@/lib/personal-agenda/personal-calendar-micro-presentation";
import { sortNormalizedCalendarItems } from "@/lib/personal-agenda/calendar-item-sort";
import type { NormalizedCalendarItem } from "@/lib/personal-agenda/normalized-calendar-item-types";

type Props = {
  tenantClub?: ClubIdentity;
  fmtCfg: TenantFormatConfig;
  dayKey: string;
  items: NormalizedCalendarItem[];
  timeLabelById: Record<string, string>;
  tenantDisplayNames?: string[];
};

export default function PersonalKalenderMobileDayAgenda({
  dayKey,
  tenantClub,
  fmtCfg,
  items,
  timeLabelById,
  tenantDisplayNames,
}: Props) {
  const t = useTranslations("PersonalDashboard.calendar");
  const sorted = sortNormalizedCalendarItems(items);
  const heading = format(new Date(`${dayKey}T12:00:00.000Z`), "EEEE, d. MMMM yyyy", { locale: de });

  return (
    <section
      data-testid="personal-kalender-mobile-day-agenda"
      aria-label={t("mobileSelectedDayAgendaAria")}
      className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-3 py-3"
    >
      <h3 className="mb-2 text-sm font-semibold text-[var(--foreground)]">{heading}</h3>
      {sorted.length === 0 ? (
        <p className="text-sm text-[var(--text-2)]" data-testid="personal-kalender-mobile-empty-day">
          {t("mobileEmptyDay")}
        </p>
      ) : (
        <ul className="divide-y divide-[var(--border)]" aria-label={heading}>
          {sorted.map((item) => (
            <li key={item.id} className="list-none">
              <CalendarRow
                row={{ item, entry: buildPersonalCalendarMicroEntry(item, fmtCfg, timeLabelById, { tenantDisplayNames }) }}
                tenant={tenantClub}
                full
              />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
