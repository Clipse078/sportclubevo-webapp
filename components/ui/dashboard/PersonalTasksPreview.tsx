import { buildPersonalInboxFilterHref } from "@/lib/personal-actions/aufgaben-scope";
import { withTaskReturnTo } from "@/lib/tasks/task-navigation";
import Link from "@/components/sce/navigation/IntentLink";
import { ProductDomainSceIcon } from "@/components/icons/ProductDomainSceIcon";
import { ChevronRight, ChevronUp, ChevronsUp } from "lucide-react";
import { taskPriorityVisual } from "@/lib/tasks/task-priority-visual";
import { cn } from "@/lib/cn";
import { getTranslations } from "next-intl/server";
import { SCE_WORKSPACE_RECORD_ROW_CLASS } from "@/lib/sce/sce-workspace-surface-styles";
import { DashboardSection } from "./DashboardSection";
import { DashboardEmptyState } from "./DashboardEmptyState";
import SceWorkspaceEmptyState from "@/components/sce/workspace/SceWorkspaceEmptyState";
import type { DashboardPersonalTaskPreviewItem } from "@/lib/dashboard/personal-attention";
import type { LiveDashboardPersonalTaskSnapshot } from "@/lib/dashboard/live-personal-task-snapshot";

type Props = {
  previewItems: DashboardPersonalTaskPreviewItem[];
  totalCount?: number | null;
  urgency?: LiveDashboardPersonalTaskSnapshot["urgency"];
  embedded?: boolean;
};

export async function PersonalTasksPreview({ previewItems, totalCount, urgency, embedded = false }: Props) {
  const t = await getTranslations("PersonalDashboard.tasks");
  const hasItems = previewItems.length > 0;

  const list = hasItems ? (
    <ul className={embedded ? "divide-y divide-[var(--border)]" : "space-y-2"} data-testid="personal-tasks-preview-list">
      {previewItems.map((item) => {
        const priority = item.priority ? taskPriorityVisual(item.priority) : null;
        const PriorityIcon = item.priority === "URGENT" ? ChevronsUp : ChevronUp;
        const metadata = [item.subtitle, item.workflowStatus ? t(item.workflowStatus === "OPEN" ? "statusOpen" : "statusInProgress") : null, item.assignedToday ? t("assignedToday") : null, item.metaLine].filter(Boolean).join(" · ");
        const inner = (
          <>
          {embedded && <span aria-hidden className="hidden size-9 shrink-0 items-center justify-center rounded-xl bg-[var(--surface-2)] text-[var(--sce-primary)] sm:inline-flex"><ProductDomainSceIcon name="tasks" size={16} /></span>}
          <div className="min-w-0 flex-1 basis-32 [overflow-wrap:anywhere]">
            <p className="text-sm sm:text-[0.9375rem] font-semibold text-[var(--foreground)]">{item.title}</p>
            {priority || metadata ? (
              <p className="mt-1 text-xs sm:text-[0.8125rem] leading-relaxed text-[var(--text-2)]">
                {priority && item.priority ? (
                  <span data-testid="personal-task-priority" data-priority={item.priority}
                    className={cn("inline-flex items-center gap-1 align-middle font-medium", priority.className)}>
                    <PriorityIcon className="size-3.5 shrink-0" data-icon-tone="inherit" aria-hidden />
                    {t(item.priority === "URGENT" ? "priorityUrgent" : "priorityHigh")}
                  </span>
                ) : null}
                {priority && metadata ? " · " : null}
                {metadata}
              </p>
            ) : null}
          </div>
          </>
        );

        const deadline = item.deadline ? (
          <div className="min-w-0 max-w-full shrink-0 text-right text-xs [overflow-wrap:anywhere] text-[var(--text-2)]">
            <p className={cn("font-medium", item.deadline.kind === "OVERDUE" && "text-[var(--sce-danger)]")}>
              {item.deadline.kind === "NONE" ? t("noDeadline") :
                item.deadline.kind === "OVERDUE" ? t("overdue") :
                item.deadline.kind === "TODAY" ? t("today") :
                item.deadline.kind === "TOMORROW" ? t("tomorrow") : item.deadline.dateLabel}
            </p>
            {["OVERDUE", "TODAY", "TOMORROW"].includes(item.deadline.kind) && item.deadline.dateLabel ? (
              <p className="mt-1 tabular-nums">{item.deadline.dateLabel}</p>
            ) : null}
          </div>
        ) : null;
        return (
          <li key={item.id}>
            {item.href ? (
              <Link
                href={withTaskReturnTo(item.href, "/dashboard")}
                className={cn(
                  SCE_WORKSPACE_RECORD_ROW_CLASS,
                  embedded && "rounded-none border-0 px-0 sm:px-0",
                  "flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1 text-[var(--foreground)] no-underline focus-visible:ring-2 focus-visible:ring-[var(--sce-primary)]",
                )}
              >
                {inner}
                {deadline}
                <ChevronRight className="h-4 w-4 shrink-0 text-[var(--muted)]" aria-hidden />
              </Link>
            ) : (
              <div className={cn(SCE_WORKSPACE_RECORD_ROW_CLASS, embedded && "rounded-none border-0 px-0 sm:px-0", "flex min-h-11 flex-wrap items-center gap-3")}>{inner}{deadline}</div>
            )}
          </li>
        );
      })}
    </ul>
  ) : embedded ? (
    <SceWorkspaceEmptyState message={t("emptyDescription")} testId="personal-tasks-empty" />
  ) : (
    <DashboardEmptyState
      icon={<ProductDomainSceIcon name="tasks" size={16} />}
      title={t("emptyTitle")}
      description={t("emptyDescription")}
      variant="cockpit"
    />
  );

  if (embedded) {
    return (
      <div data-testid="personal-tasks-preview">
        {urgency && (urgency.overdueCount > 0 || urgency.dueTodayCount > 0 || (urgency.assignedTodayCount ?? 0) > 0) ? (
          <p role="status" className="flex flex-wrap gap-2 pb-2 [&>span]:rounded-full [&>span]:px-2.5 [&>span]:py-1 [&>span]:text-xs text-sm font-medium tabular-nums" data-testid="personal-task-urgency">
            {urgency.overdueCount > 0 ? (
              <span className="bg-[color-mix(in_srgb,var(--sce-danger)_8%,transparent)] text-[var(--sce-danger)]">{t("overdueCount", { count: urgency.overdueCount })}</span>
            ) : null}
            {urgency.dueTodayCount > 0 ? (
              <span className="text-[var(--text-2)]">{t("dueTodayCount", { count: urgency.dueTodayCount })}</span>
            ) : null}
            {(urgency.assignedTodayCount ?? 0) > 0 ? (
              <span className="bg-[var(--surface-2)] text-[var(--foreground)]">{t("assignedTodayCount", { count: urgency.assignedTodayCount ?? 0 })}</span>
            ) : null}
          </p>
        ) : null}
        {list}
        {totalCount != null && totalCount > previewItems.length ? (
          <Link href={buildPersonalInboxFilterHref("tasks")} className="sce-link-primary mt-2 inline-flex min-h-11 items-center text-sm font-medium">
            {t("showingCount", { shown: previewItems.length, count: totalCount })}
          </Link>
        ) : null}
      </div>
    );
  }

  return (
    <DashboardSection
      title={t("title")}
      icon={<ProductDomainSceIcon name="tasks" size={16} />}
      iconAccent="info"
      variant={hasItems ? "card" : "flat"}
      density={hasItems ? "default" : "compact"}
      bodyClassName={hasItems ? "px-4 py-1.5 sm:px-5 sm:py-2" : "px-0 py-0"}
      actions={
        <Link
          href="/dashboard/aufgaben?bereich=meine"
          className="sce-link-primary text-[0.8125rem] font-medium"
        >
          {t("viewAll")} →
        </Link>
      }
    >
      {list}
    </DashboardSection>
  );
}
