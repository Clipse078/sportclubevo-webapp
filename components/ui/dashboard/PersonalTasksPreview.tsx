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

export function PersonalTasksTitle({ label, count }: { label: string; count: string | null }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-x-3 gap-y-1">
      <span>{label}</span>
      {count && <span className="border-s border-[var(--border)] ps-3 text-sm font-medium tracking-normal tabular-nums">{count}</span>}
    </span>
  );
}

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
    <ul className={embedded ? "@container divide-y divide-[var(--border)]" : "space-y-2"} data-testid="personal-tasks-preview-list">
      {previewItems.map((item) => {
        const priority = item.priority ? taskPriorityVisual(item.priority) : null;
        const PriorityIcon = item.priority === "URGENT" ? ChevronsUp : ChevronUp;
        const metadata = [item.subtitle, item.workflowStatus ? t(item.workflowStatus === "OPEN" ? "statusOpen" : "statusInProgress") : null, !embedded && item.assignedToday ? t("assignedToday") : null, item.metaLine].filter(Boolean).join(" · ");
        const inner = (
          <>
          {embedded && <span aria-hidden data-testid="task-ring" className="size-[1.0625rem] self-start rounded-full border-2 border-[var(--sce-primary)] mt-1 @lg:self-center @lg:mt-0" />}
          <div className="min-w-0 flex-1 basis-32 [overflow-wrap:anywhere]">
            <p className="text-[0.9375rem] font-semibold leading-snug [text-wrap:pretty] text-[var(--foreground)]">{item.title}</p>
            {priority || metadata ? (
              <p className="mt-1 text-[0.8125rem] leading-snug text-[var(--text-2)]">
                {priority && item.priority ? (
                  <span data-testid="personal-task-priority" data-priority={item.priority}
                    className={cn("inline-flex items-center gap-1 align-middle font-semibold", priority.className)}>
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

        const assigned = embedded && item.assignedToday;
        const deadline = item.deadline || assigned ? (
          <div className={cn("min-w-0 text-[0.8125rem] leading-snug [overflow-wrap:anywhere] text-[var(--text-2)]",
            embedded ? "col-start-2 flex flex-wrap items-baseline gap-x-2 gap-y-0.5 @lg:col-start-3 @lg:block @lg:text-right @lg:min-w-24 @lg:max-w-36 @lg:tabular-nums" : "text-right")}>
            {assigned && <p className="font-semibold text-blue-700 dark:text-blue-300">{t("assignedToday")}</p>}
            {item.deadline && <>
            <p className={cn("font-medium", item.deadline.kind === "OVERDUE" && "font-semibold text-[var(--sce-danger)]")}>
              {item.deadline.kind === "NONE" ? t("noDeadline") :
                item.deadline.kind === "OVERDUE" ? t("overdue") :
                item.deadline.kind === "TODAY" ? t("today") :
                item.deadline.kind === "TOMORROW" ? t("tomorrow") : item.deadline.dateLabel}
            </p>
            {["OVERDUE", "TODAY", "TOMORROW"].includes(item.deadline.kind) && item.deadline.dateLabel ? (
              <p className="tabular-nums @lg:mt-0.5">{item.deadline.dateLabel}</p>
            ) : null}
            </>}
          </div>
        ) : null;
        const rowClass = cn(
          SCE_WORKSPACE_RECORD_ROW_CLASS,
          "min-h-11 items-center text-[var(--foreground)] no-underline focus-visible:ring-2 focus-visible:ring-[var(--sce-primary)]",
          embedded
            ? "grid grid-cols-[1rem_minmax(0,1fr)_1rem] gap-x-3 gap-y-1 rounded-none border-0 px-0 py-3 sm:px-0 @lg:grid-cols-[1rem_minmax(0,1fr)_auto_1rem] @lg:gap-x-4"
            : "flex flex-wrap gap-3",
        );
        return (
          <li key={item.id}>
            {item.href ? (
              <Link
                href={withTaskReturnTo(item.href, "/dashboard")}
                className={rowClass}
              >
                {inner}
                {deadline}
                <ChevronRight className={cn("size-4 shrink-0 text-[var(--sce-primary)]", embedded && "col-start-3 row-start-1 row-span-2 @lg:col-start-4 @lg:row-span-1")} aria-hidden />
              </Link>
            ) : (
              <div className={rowClass}>{inner}{deadline}</div>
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
          <p role="status" className="flex flex-wrap items-center gap-y-1 pb-2 text-sm font-semibold tabular-nums divide-x divide-[var(--border)] [&>span]:pe-3 [&>span:not(:first-child)]:ps-3" data-testid="personal-task-urgency">
            {urgency.overdueCount > 0 ? (
              <span className="text-[var(--sce-danger)]" title={t("overdueCount", { count: urgency.overdueCount })}>{t("shortOverdue", { count: urgency.overdueCount })}</span>
            ) : null}
            {urgency.dueTodayCount > 0 ? (
              <span className="text-[var(--text-2)]" title={t("dueTodayCount", { count: urgency.dueTodayCount })}>{t("shortDue", { count: urgency.dueTodayCount })}</span>
            ) : null}
            {(urgency.assignedTodayCount ?? 0) > 0 ? (
              <span className="text-blue-700 dark:text-blue-300" title={t("assignedTodayCount", { count: urgency.assignedTodayCount ?? 0 })}>{t("shortAssigned", { count: urgency.assignedTodayCount ?? 0 })}</span>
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
