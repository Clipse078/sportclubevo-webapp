import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { SceBreadcrumbs, type SceBreadcrumbItem } from "@/components/sce/navigation/SceBreadcrumbs";
import { SceWorkspaceHeader, type SceWorkspaceHeaderProps } from "./SceWorkspaceHeader";

export type SceWorkspaceChromeProps = {
  breadcrumbs?: SceBreadcrumbItem[];
  /** Responsive presentation for a root workspace with equivalent navigation in the app shell. */
  breadcrumbsClassName?: string;
  header?: SceWorkspaceHeaderProps;
  contextTabs?: ReactNode;
  children?: ReactNode;
  className?: string;
  contentClassName?: string;
  /** When set, wraps main content in SceWorkspaceSurface rhythm (padding only). */
  density?: "standard" | "dense";
};

/**
 * Canonical workspace composition — breadcrumbs → header → optional context tabs → content.
 * One system; domain layouts may omit layers or use dense spacing.
 */
export function SceWorkspaceChrome({
  breadcrumbs,
  breadcrumbsClassName,
  header,
  contextTabs,
  children,
  className,
  contentClassName,
  density = "standard",
}: SceWorkspaceChromeProps) {
  return (
    <div
      className={cn("min-w-0", className)}
      data-sce-workspace-chrome
      data-testid="sce-workspace-chrome"
    >
      {breadcrumbs && breadcrumbs.length > 0 ? (
        <SceBreadcrumbs items={breadcrumbs} className={breadcrumbsClassName} />
      ) : null}
      {header ? <SceWorkspaceHeader {...header} /> : null}
      {contextTabs ? (
        <div className="mb-4 min-w-0 border-b border-[var(--sce-color-border-standard)]">
          {contextTabs}
        </div>
      ) : null}
      <main
        id="sce-workspace-main"
        data-sce-page-shell
        className={cn(
          "min-w-0",
          density === "dense" ? "space-y-4" : "space-y-6",
          contentClassName,
        )}
      >
        {children}
      </main>
    </div>
  );
}
