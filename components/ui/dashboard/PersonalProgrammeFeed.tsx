"use client";

import { useMemo } from "react";
import Link from "@/components/sce/navigation/IntentLink";
import { useTranslations } from "next-intl";
import { CalendarDays } from "lucide-react";
import type { TenantFormatConfig } from "@/lib/tenant-runtime/formatters";
import type { ProgrammeFeedGroup } from "@/lib/personal-agenda/programme-feed-groups";
import { cn } from "@/lib/cn";
import { DashboardEmptyState } from "./DashboardEmptyState";
import SceWorkspaceEmptyState from "@/components/sce/workspace/SceWorkspaceEmptyState";
import { PersonalProgrammePreviewRow } from "./PersonalProgrammePreviewRow";

export type PersonalProgrammeFeedProps = {
  fmtCfg?: TenantFormatConfig;
  groups: ProgrammeFeedGroup[];
  supported: boolean;
  highlightedDayKey?: string | null;
  timeLabelById: Record<string, string>;
  viewAllHref?: string;
  /** The selected date is already shown above the single-day list. */
  hideDayHeading?: boolean;
  embedded?: boolean;
  className?: string;
};

export function PersonalProgrammeFeed({
  fmtCfg,
  groups,
  supported,
  highlightedDayKey,
  timeLabelById,
  viewAllHref,
  hideDayHeading = false,
  embedded = false,
  className,
}: PersonalProgrammeFeedProps) {
  const t = useTranslations("PersonalDashboard.programme");

  const nextActivityId = useMemo(() => {
    for (const group of groups) {
      const first = group.items[0];
      if (first) return first.id;
    }
    return null;
  }, [groups]);

  const body = (
    <>
      {!supported ? (
        <p className="text-sm text-[var(--text-2)]">{t("unsupported")}</p>
      ) : groups.length === 0 ? (
        embedded ? (
          <SceWorkspaceEmptyState message={t("emptyDescription")} testId="personal-programme-empty" />
        ) : (
          <DashboardEmptyState
            icon={<CalendarDays className="h-5 w-5" />}
            title={t("emptyTitle")}
            description={t("emptyDescription")}
            variant="compact"
          />
        )
      ) : (
        <div className="space-y-3 md:space-y-4">
          {groups.map((group) => {
            const label =
              group.labelKind === "today"
                ? t("groupToday")
                : group.labelKind === "tomorrow"
                  ? t("groupTomorrow")
                  : group.dateLabel ?? group.dayKey;

            const highlighted = highlightedDayKey === group.dayKey;

            const dayHighlighted = highlighted;
            const nextUpcomingForDay =
              nextActivityId != null &&
              group.items.some((entry) => entry.id === nextActivityId);

            return (
              <div key={group.dayKey} data-day-key={group.dayKey} className="min-w-0 scroll-mt-28 [overflow-wrap:anywhere]">
                {!hideDayHeading && (
                  <h3
                    className={cn(
                      "mb-2 text-xs font-semibold",
                      dayHighlighted ? "text-[var(--foreground)]" : "text-[var(--muted)]",
                    )}
                  >
                    {label}
                  </h3>
                )}
                <ol aria-label={label} className={hideDayHeading ? "divide-y divide-[var(--border)]" : "space-y-2.5 md:space-y-3"}>
                  {group.items.map((item) => (
                    <li
                      key={item.id}
                      className="min-w-0 list-none"
                      data-programme-day-row={dayHighlighted ? "highlighted" : undefined}
                    >
                      <PersonalProgrammePreviewRow
                        item={item}
                        timeLabel={timeLabelById[item.id] ?? "—"}
                        fmtCfg={fmtCfg}
                        showDateTile={!hideDayHeading}
                        className={hideDayHeading ? "rounded-none border-0 px-0 py-3 shadow-none hover:bg-[var(--surface-2)]" : undefined}
                        highlighted={!hideDayHeading && nextUpcomingForDay && item.id === nextActivityId}
                        dashboardCockpitPreview
                      />
                    </li>
                  ))}
                </ol>
              </div>
            );
          })}
        </div>
      )}
    </>
  );

  if (embedded) {
    return (
      <div className={cn("min-w-0", className)} data-testid="personal-programme-feed">
        {body}
      </div>
    );
  }

  return (
    <section
      aria-labelledby="personal-programme-heading"
      className={cn("min-w-0", className)}
      data-testid="personal-programme-feed"
    >
      <div className="mb-2 flex min-w-0 flex-wrap items-center justify-between gap-2 [overflow-wrap:anywhere]">
        <div className="flex min-w-0 items-center gap-2">
          <span
            className="inline-flex h-7 w-7 items-center justify-center rounded-[var(--radius-md)] bg-[var(--surface-2)] text-[var(--sce-primary)]"
            aria-hidden
          >
            <CalendarDays className="h-4 w-4" />
          </span>
          <h2 id="personal-programme-heading" className="text-sm font-semibold tracking-tight">
            {t("title")}
          </h2>
        </div>
        {viewAllHref && supported ? (
          <Link
            href={viewAllHref}
            className="sce-link-primary inline-flex min-h-11 min-w-0 max-w-full items-center rounded-lg px-2 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sce-primary)]"
            data-testid="personal-programme-view-all"
          >
            {t("viewAll")} →
          </Link>
        ) : null}
      </div>
      {body}
    </section>
  );
}
