import type { ReactNode } from "react";
import { PageActions } from "@/components/ui/page/PageActions";
import type { BreadcrumbItem } from "@/components/ui/page";
import { SceWorkspaceChrome } from "@/components/sce/workspace/SceWorkspaceChrome";
import { LoadingSkeleton } from "@/components/ui/LoadingSkeleton";
import { cn } from "@/lib/cn";

export type DetailPagePatternProps = {
  // ── Header ────────────────────────────────────────────────────────────────
  /** Short uppercase eyebrow label above the title. */
  eyebrow?: ReactNode;
  /** Primary page title (record name, document title, etc.). */
  title: string;
  /** Replaces the default h1 with an interactive heading that owns its semantics. */
  heading?: ReactNode;
  /** Optional supporting description. */
  description?: string;
  /** Optional badge rendered inline after the title (e.g. status pill). */
  headerBadge?: ReactNode;
  /** Optional record identity visual and supporting details. */
  headerLeading?: ReactNode;
  headerIdentityDetails?: ReactNode;
  headerClassName?: string;
  /** Breadcrumb trail shown above the header. */
  breadcrumbs?: BreadcrumbItem[];
  /** Finance-style horizontal tabs below the page header. */
  contextTabs?: ReactNode;
  /** Primary header-level CTAs (top-right: edit, delete, export…). */
  headerActions?: ReactNode;
  // ── Summary ────────────────────────────────────────────────────────────────
  /**
   * Optional summary / metadata panel shown below the header and above the
   * main content grid. Typically a Card with key record attributes.
   */
  summary?: ReactNode;
  // ── Main grid ──────────────────────────────────────────────────────────────
  /**
   * Primary content column. On lg+ screens this becomes the wider left column
   * when a sidebar is provided.
   */
  children: ReactNode;
  /**
   * Optional right sidebar column (lg+ screens: ~320 px wide).
   * Use for supplementary info: activity feed, quick actions, related records.
   */
  sidebar?: ReactNode;
  // ── Loading ────────────────────────────────────────────────────────────────
  /** When true, renders a full-page skeleton in place of summary + content. */
  loading?: boolean;
  // ── Shell ──────────────────────────────────────────────────────────────────
  className?: string;
};

/**
 * DetailPagePattern
 *
 * Reusable structural shell for record-detail / show pages.
 * Composes: PageBreadcrumbs · PageHeader · PageActions · LoadingSkeleton
 *
 * Does NOT include PageShell — callers wrap with <PageShell fullWidth> when
 * using inside the admin layout.
 *
 * Structure:
 *   breadcrumbs → header row (title + badge + actions) → summary
 *   → two-column grid [main content | sidebar]
 *
 * Usage:
 *   <PageShell fullWidth>
 *     <DetailPagePattern
 *       eyebrow="Teams"
 *       title="FC Musterhausen U18"
 *       headerBadge={<Badge variant="success">Aktiv</Badge>}
 *       breadcrumbs={[
 *         { label: "Dashboard", href: "/dashboard" },
 *         { label: "Teams", href: "/dashboard/teams" },
 *         { label: "FC Musterhausen U18" },
 *       ]}
 *       headerActions={<Button variant="secondary">Bearbeiten</Button>}
 *       summary={<TeamMetaCard team={team} />}
 *       sidebar={<ActivityFeed items={activity} />}
 *       loading={isLoading}
 *     >
 *       <SectionCard title="Mitglieder">…</SectionCard>
 *       <SectionCard title="Spielplan">…</SectionCard>
 *     </DetailPagePattern>
 *   </PageShell>
 */
export function DetailPagePattern({
  eyebrow,
  title,
  heading,
  description,
  headerBadge,
  headerLeading,
  headerIdentityDetails,
  headerClassName,
  breadcrumbs,
  contextTabs,
  headerActions,
  summary,
  children,
  sidebar,
  loading = false,
  className,
}: DetailPagePatternProps) {
  return (
    <SceWorkspaceChrome
      className={cn("flex min-w-0 flex-col", className)}
      breadcrumbs={breadcrumbs}
      contextTabs={contextTabs}
      header={{
        eyebrow,
        title,
        heading,
        description,
        badge: headerBadge,
        leading: headerLeading,
        identityDetails: headerIdentityDetails,
        className: headerClassName,
        secondaryActions: headerActions ? <PageActions>{headerActions}</PageActions> : undefined,
      }}
    >
      {loading ? (
        <LoadingSkeleton variant="page" />
      ) : (
        <>
          {summary ? <div className="min-w-0 [overflow-wrap:anywhere]">{summary}</div> : null}

          {sidebar ? (
            <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
              <div className="flex min-w-0 flex-col gap-4">{children}</div>
              <aside className="flex min-w-0 flex-col gap-4">{sidebar}</aside>
            </div>
          ) : (
            <div className="flex min-w-0 flex-col gap-4">{children}</div>
          )}
        </>
      )}
    </SceWorkspaceChrome>
  );
}
