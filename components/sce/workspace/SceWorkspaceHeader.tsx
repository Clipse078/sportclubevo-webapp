import type { ReactNode } from "react";
import { PageActions } from "@/components/ui/page/PageActions";
import { PageHeader } from "@/components/ui/page/PageHeader";
import { cn } from "@/lib/cn";
import { SCE_WORKSPACE_HEADER_ACTIONS_CLASS } from "@/lib/design-system/sce-responsive-accessibility-micro-ux";

export type SceWorkspaceHeaderProps = {
  eyebrow?: ReactNode;
  title: string;
  /** Replaces the default h1 with an interactive heading that owns its semantics. */
  heading?: ReactNode;
  leading?: ReactNode;
  identityDetails?: ReactNode;
  description?: string;
  badge?: ReactNode;
  primaryAction?: ReactNode;
  secondaryActions?: ReactNode;
  metadata?: ReactNode;
  className?: string;
  descriptionTestId?: string;
};

/**
 * Canonical workspace / page header — object identity + calm actions.
 * Does not duplicate breadcrumb or tab hierarchy (`PREMIUM_DOES_NOT_MEAN_OVERSIZED`).
 */
export function SceWorkspaceHeader({
  eyebrow,
  title,
  heading,
  leading,
  identityDetails,
  description,
  badge,
  primaryAction,
  secondaryActions,
  metadata,
  className,
  descriptionTestId,
}: SceWorkspaceHeaderProps) {
  const hasActions = Boolean(primaryAction || secondaryActions);

  return (
    <div className={cn("mb-6 space-y-3", className)} data-meeting-workspace-detail-header>
      <div
        className={cn(
          "flex flex-col gap-4",
          hasActions && "lg:flex-row lg:flex-wrap lg:items-start lg:justify-between",
        )}
      >
        {leading||identityDetails?<div className="flex min-w-0 flex-1 items-center gap-4 sm:gap-5 lg:basis-72">
          {leading}
          <div className="min-w-0 flex-1">
            <PageHeader eyebrow={eyebrow} title={title} heading={heading} description={description} badge={badge} className="mb-0" descriptionTestId={descriptionTestId}/>
            {identityDetails?<div className="mt-2 min-w-0">{identityDetails}</div>:null}
          </div>
        </div>:<PageHeader
          eyebrow={eyebrow}
          title={title}
          heading={heading}
          description={description}
          badge={badge}
          className={cn("mb-0", hasActions && "flex-1 lg:basis-72")}
          descriptionTestId={descriptionTestId}
        />}
        {hasActions ? (
          <PageActions className={cn(SCE_WORKSPACE_HEADER_ACTIONS_CLASS, "lg:pt-1")}>
            {secondaryActions}
            {primaryAction}
          </PageActions>
        ) : null}
      </div>
      {metadata ? <div className="min-w-0">{metadata}</div> : null}
    </div>
  );
}
