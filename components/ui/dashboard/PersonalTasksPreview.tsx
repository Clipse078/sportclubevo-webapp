import { withTaskReturnTo } from "@/lib/tasks/task-navigation";
import Link from "@/components/sce/navigation/IntentLink";
import { ProductDomainSceIcon } from "@/components/icons/ProductDomainSceIcon";
import { ChevronRight } from "lucide-react";
import { cn } from "@/lib/cn";
import { getTranslations } from "next-intl/server";
import { SCE_WORKSPACE_RECORD_ROW_CLASS } from "@/lib/sce/sce-workspace-surface-styles";
import { DashboardSection } from "./DashboardSection";
import { DashboardEmptyState } from "./DashboardEmptyState";
import SceWorkspaceEmptyState from "@/components/sce/workspace/SceWorkspaceEmptyState";
import type { DashboardPersonalTaskPreviewItem } from "@/lib/dashboard/personal-attention";

type Props = {
  previewItems: DashboardPersonalTaskPreviewItem[];
  embedded?: boolean;
};

export async function PersonalTasksPreview({ previewItems, embedded = false }: Props) {
  const t = await getTranslations("PersonalDashboard.tasks");
  const hasItems = previewItems.length > 0;

  const list = hasItems ? (
    <ul className="space-y-2" data-testid="personal-tasks-preview-list">
      {previewItems.map((item) => {
        const inner = (
          <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
            <p className="text-sm font-semibold text-[var(--foreground)]">{item.title}</p>
            {item.subtitle || item.metaLine ? (
              <p className="mt-1 text-xs leading-relaxed text-[var(--text-2)]">
                {[item.subtitle, item.metaLine].filter(Boolean).join(" · ")}
              </p>
            ) : null}
          </div>
        );

        return (
          <li key={item.id}>
            {item.href ? (
              <Link
                href={withTaskReturnTo(item.href, "/dashboard")}
                className={cn(
                  SCE_WORKSPACE_RECORD_ROW_CLASS,
                  "flex items-center gap-3 text-[var(--foreground)] no-underline focus-visible:ring-2 focus-visible:ring-[var(--sce-primary)]",
                )}
              >
                {inner}
                <ChevronRight className="h-4 w-4 shrink-0 text-[var(--muted)]" aria-hidden />
              </Link>
            ) : (
              <div className={SCE_WORKSPACE_RECORD_ROW_CLASS}>{inner}</div>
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
    return <div data-testid="personal-tasks-preview">{list}</div>;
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
