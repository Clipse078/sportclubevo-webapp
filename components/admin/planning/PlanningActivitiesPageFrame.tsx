import type { ReactNode } from "react";
import { PageShell } from "@/components/ui/page";
import type { BreadcrumbItem } from "@/components/ui/page";
import { SceWorkspaceChrome } from "@/components/sce/workspace/SceWorkspaceChrome";
import type { ScePageWidthMode } from "@/lib/shell/sce-page-layout";

export { SceWorkspaceChrome };

export type PlanningActivitiesBreadcrumbSegment = {
  label: string;
  href?: string;
};

/** Finance-style planning breadcrumbs: Dashboard › Planung › … › leaf. */
export function buildPlanningActivitiesBreadcrumbs(
  leaf: string,
  trail: readonly PlanningActivitiesBreadcrumbSegment[] = [],
): BreadcrumbItem[] {
  return [
    { label: "Dashboard", href: "/dashboard" },
    { label: "Planung", href: "/dashboard/planner/week" },
    ...trail.map((segment) => ({
      label: segment.label,
      href: segment.href,
    })),
    { label: leaf },
  ];
}

export type PlanningActivitiesPageFrameProps = {
  title: string;
  description?: string;
  breadcrumbLeaf: string;
  compactHeader?: boolean;
  breadcrumbTrail?: readonly PlanningActivitiesBreadcrumbSegment[];
  primaryAction?: ReactNode;
  secondaryActions?: ReactNode;
  contextTabs?: ReactNode;
  children: ReactNode;
  className?: string;
  contentClassName?: string;
  shellClassName?: string;
  fullWidth?: boolean;
  widthMode?: ScePageWidthMode;
  density?: "standard" | "dense";
  descriptionTestId?: string;
};

export function PlanningActivitiesPageFrame({
  title,
  description,
  compactHeader = false,
  breadcrumbLeaf,
  breadcrumbTrail,
  primaryAction,
  secondaryActions,
  contextTabs,
  children,
  className,
  contentClassName,
  shellClassName,
  fullWidth,
  widthMode,
  density = "dense",
  descriptionTestId,
}: PlanningActivitiesPageFrameProps) {
  return (
    <PageShell className={shellClassName} fullWidth={fullWidth} widthMode={widthMode}>
      <SceWorkspaceChrome
        className={className}
        contentClassName={contentClassName}
        breadcrumbs={compactHeader ? undefined : buildPlanningActivitiesBreadcrumbs(breadcrumbLeaf, breadcrumbTrail)}
        contextTabs={contextTabs}
        density={density}
        header={{
          eyebrow: compactHeader ? undefined : "Planung",
          className: compactHeader ? "mb-2 [&>div:first-child]:flex-row [&>div:first-child]:items-center [&>div:first-child]:justify-between [&>div:first-child]:gap-1 [&>div:first-child>div:last-child]:w-auto" : undefined,
          title,
          description,
          descriptionTestId,
          primaryAction,
          secondaryActions,
        }}
      >
        {children}
      </SceWorkspaceChrome>
    </PageShell>
  );
}
