"use client";
import { ProductDomainSceIcon } from "@/components/icons/ProductDomainSceIcon";

import Link from "@/components/sce/navigation/IntentLink";
import { useTranslations } from "next-intl";
import { ChevronDown, ChevronRight, ScrollText } from "lucide-react";
import type { CommandCenterNewsItem } from "@/lib/dashboard/command-center-presentation";
import { DashboardNewsSection } from "./DashboardNewsGrid";
import { DashboardActivityFeed, type DashboardActivityItem } from "./DashboardActivityFeed";
import { DashboardEmptyState } from "./DashboardEmptyState";
import { cn } from "@/lib/cn";
import { SCE_WORKSPACE_SECTION_SHELL_CLASS } from "@/lib/sce/sce-workspace-surface-styles";

export type PersonalDashboardSecondaryProps = {
  newsItems: CommandCenterNewsItem[];
  activityItems: DashboardActivityItem[];
  className?: string;
};

export function PersonalDashboardSecondary({
  newsItems,
  activityItems,
  className,
}: PersonalDashboardSecondaryProps) {
  const t = useTranslations("PersonalDashboard.secondary");

  if (newsItems.length === 0 && activityItems.length === 0) {
    return null;
  }

  return (
    <details
      open
      className={cn(
        "group overflow-hidden",
        SCE_WORKSPACE_SECTION_SHELL_CLASS,
        className,
      )}
      data-testid="personal-dashboard-secondary"
    >
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--surface-2)] px-5 py-3.5 text-sm font-semibold text-[var(--foreground)] marker:content-none [&::-webkit-details-marker]:hidden">
        <span id="dashboard-secondary-summary">
          {newsItems.length ? t("summary") : t("activityTitle")}
        </span>
        <ChevronDown className="h-4 w-4 shrink-0 text-[var(--muted)] motion-safe:transition-transform group-open:rotate-180" aria-hidden />
      </summary>

      <div className="grid grid-cols-1 gap-4 p-3 sm:p-4">
        {newsItems.length > 0 ? (
          <section className="min-w-0 overflow-hidden px-4 sm:px-5" aria-labelledby="dashboard-secondary-news">
            <header className="flex items-center gap-2 border-b border-[var(--border)] py-4 text-[var(--sce-primary)]">
              <ProductDomainSceIcon name="news" size={16} className="h-4 w-4 text-[var(--sce-primary)]" />
              <h2 id="dashboard-secondary-news" className="text-base font-semibold text-[var(--foreground)]">
                {t("newsTitle")}
              </h2>
            </header>
            <DashboardNewsSection
              items={newsItems}
              variant="compact"
              maxItems={2}
              embedded
            />
            <Link href="/dashboard/website/news" className="sce-link-primary flex min-h-12 items-center justify-between gap-2 border-t border-[var(--border)] text-sm font-semibold">
              {t("newsViewAll")} <ChevronRight size={16} aria-hidden />
            </Link>
          </section>
        ) : null}

        <section className="min-w-0 overflow-hidden px-4 sm:px-5" aria-labelledby={newsItems.length ? "dashboard-secondary-activity" : "dashboard-secondary-summary"}>
          {newsItems.length > 0 && (
            <header className="flex items-center gap-2 border-b border-[var(--border)] py-4 text-[var(--sce-primary)]">
              <ScrollText className="h-4 w-4 text-[var(--muted)]" aria-hidden />
              <h2 id="dashboard-secondary-activity" className="text-base font-semibold text-[var(--foreground)]">
                {t("activityTitle")}
              </h2>
            </header>
          )}
          <DashboardActivityFeed
            items={activityItems}
            emptyState={
              <DashboardEmptyState
                icon={<ProductDomainSceIcon name="website" size={20} />}
                title={t("activityEmptyTitle")}
                description={t("activityEmptyDescription")}
                variant="compact"
              />
            }
          />
          {activityItems.length > 0 ? (
            <Link href="/dashboard/logs" className="sce-link-primary flex min-h-12 items-center justify-between gap-2 border-t border-[var(--border)] text-sm font-semibold">
              {t("activityViewAll")} <ChevronRight size={16} aria-hidden />
            </Link>
          ) : null}
        </section>
      </div>
    </details>
  );
}
