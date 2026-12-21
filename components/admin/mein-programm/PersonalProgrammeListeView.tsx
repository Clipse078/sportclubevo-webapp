"use client";

import { AddToCalendar } from "@/components/ui/calendar/AddToCalendar";

import { useMemo } from "react";
import { useTranslations } from "next-intl";
import { CalendarDays } from "lucide-react";
import type { TenantFormatConfig } from "@/lib/tenant-runtime/formatters";
import type { PersonalProgrammeItem } from "@/lib/personal-agenda/personal-programme-types";
import { buildProgrammeFeedGroups } from "@/lib/personal-agenda/programme-feed-groups";
import { buildProgrammeItemTimeLabelById } from "@/lib/personal-agenda/build-programme-item-time-labels";
import { PersonalProgrammePreviewRow } from "@/components/ui/dashboard/PersonalProgrammePreviewRow";
import { DashboardEmptyState } from "@/components/ui/dashboard/DashboardEmptyState";
type Props = {
  items: PersonalProgrammeItem[];
  timeZone: string;
  locale: string;
  supported: boolean;
  filtersActive?: boolean;
  fmtCfg: TenantFormatConfig;
};

export default function PersonalProgrammeListeView({
  items,
  timeZone,
  locale,
  supported,
  filtersActive = false,
  fmtCfg,
}: Props) {
  const t = useTranslations("PersonalDashboard.programme");

  const groups = useMemo(
    () =>
      buildProgrammeFeedGroups({
        items,
        timeZone,
        locale,
      }),
    [items, timeZone, locale],
  );

  const timeLabelById = useMemo(
    () => buildProgrammeItemTimeLabelById(items, fmtCfg),
    [items, fmtCfg],
  );

  if (!supported) {
    return (
      <p className="text-sm text-[var(--text-2)]" data-testid="personal-programme-unsupported">
        {t("unsupported")}
      </p>
    );
  }

  if (groups.length === 0) {
    return (
      <div data-testid="personal-programme-liste-empty">
        <DashboardEmptyState
          icon={<CalendarDays className="h-5 w-5" />}
          title={filtersActive ? "Keine Aktivitäten für diese Auswahl" : t("emptyTitle")}
          description={filtersActive ? undefined : t("emptyDescription")}
          variant="compact"
          variantSemantic={filtersActive ? "FILTERED_NO_RESULTS" : "NO_DATA"}
          compactLayout="inline"
        />
      </div>
    );
  }

  return (
    <div className="space-y-5" data-testid="personal-programme-liste">
      {groups.map((group) => {
        const label =
          group.labelKind === "today"
            ? t("groupToday")
            : group.labelKind === "tomorrow"
              ? t("groupTomorrow")
              : group.dateLabel ?? group.dayKey;

        return (
          <section
            key={group.dayKey}
            aria-labelledby={`mein-programm-day-${group.dayKey}`}
            data-day-key={group.dayKey}
          >
            <h2
              id={`mein-programm-day-${group.dayKey}`}
              className="mb-3 border-b border-[var(--border)] pb-2 text-base font-semibold tracking-tight text-[var(--foreground)]"
            >
              {label}
            </h2>
            <ol className="space-y-2">
              {group.items.map((item) => (
                <li
                  key={item.id}
                  className="flex min-w-0 list-none items-center gap-1"
                  data-testid={`personal-programme-liste-row-${item.id}`}
                >
                  <div className="min-w-0 flex-1">
                    <PersonalProgrammePreviewRow
                      item={item}
                      timeLabel={timeLabelById[item.id] ?? "—"}
                      highlighted={false}
                    />
                  </div>
                  <AddToCalendar compact resourceKey={item.id} title={item.title}
                    scheduleLabel={[label, timeLabelById[item.id]].filter(Boolean).join(" · ")}
                    status={item.status} model={item.canonicalPresentation} />
                </li>
              ))}
            </ol>
          </section>
        );
      })}
    </div>
  );
}
