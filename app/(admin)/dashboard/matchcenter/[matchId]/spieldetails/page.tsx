import { notFound } from "next/navigation";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { requireAnyPermission } from "@/lib/permissions/require-any-permission";
import { getActiveTenant } from "@/lib/tenants/active-tenant";
import { getTenantClubCrestUrlCached } from "@/lib/server/request-cache";
import { loadSfvSpieldetailsPage } from "@/lib/matchcenter/load-sfv-spieldetails-page.server";
import { resolveSpieldetailsBackHref } from "@/lib/matchcenter/sfv-spieldetails-href";
import SpieldetailsAccessDenied from "@/components/admin/matchcenter/SpieldetailsAccessDenied";
import SfvSpieldetailsSurface from "@/components/admin/matchcenter/SfvSpieldetailsSurface";
import SpieldetailsSummaryHeader from "@/components/admin/matchcenter/spieldetails/SpieldetailsSummaryHeader";
import ResultateReturnLink from "@/components/admin/matchcenter/ResultateReturnLink";
import { PageShell } from "@/components/ui/page/PageShell";
import { DetailPagePattern } from "@/components/ui/patterns";
import { buildPlanningActivitiesBreadcrumbs } from "@/components/admin/planning/PlanningActivitiesPageFrame";

type PageProps = {
  params: Promise<{ matchId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

function firstParam(value: string | string[] | undefined): string | undefined {
  if (Array.isArray(value)) return value[0];
  return value;
}

export default async function SfvSpieldetailsPage({ params, searchParams }: PageProps) {
  await requireAnyPermission([PERMISSIONS.EVENTS_VIEW, PERMISSIONS.EVENTS_MANAGE]);

  const tenantContext = await getActiveTenant();
  if (!tenantContext) {
    notFound();
  }

  const { matchId } = await params;
  const resolvedSearchParams = await searchParams;
  const backHref = resolveSpieldetailsBackHref({
    from: firstParam(resolvedSearchParams.from),
    month: firstParam(resolvedSearchParams.month),
    teamId: firstParam(resolvedSearchParams.teamId),
  });

  const locale = tenantContext.locale ?? "de-CH";
  const timezone = tenantContext.timezone ?? "Europe/Zurich";
  const tenantClubName = tenantContext.name?.trim() || null;
  const tenantLogoUrl = await getTenantClubCrestUrlCached(tenantContext.id);

  const loaded = await loadSfvSpieldetailsPage({
    tenantId: tenantContext.id,
    matchId,
    locale,
    timezone,
    tenantLogoUrl,
    tenantClubName,
  });

  if (!loaded.ok) {
    if ("notFound" in loaded && loaded.notFound) {
      notFound();
    }
    if ("accessError" in loaded) {
      return (
        <PageShell fullWidth>
          <SpieldetailsAccessDenied
            reason={loaded.accessError.reason}
            message={loaded.accessError.message}
            backHref={backHref}
          />
        </PageShell>
      );
    }
    notFound();
  }

  const title = `${loaded.matchBrief.homeName} – ${loaded.matchBrief.awayName}`;
  const metaLine =
    [loaded.matchBrief.competitionLabel, loaded.matchBrief.dateLabel, loaded.matchBrief.venueLabel]
      .filter((part): part is string => Boolean(part?.trim()))
      .join(" · ") || "SFV Spieldetails";

  return (
    <PageShell fullWidth>
      <DetailPagePattern
        eyebrow="Planung"
        title={title}
        description={metaLine}
        breadcrumbs={buildPlanningActivitiesBreadcrumbs("Spieldetails", [
          { label: "Spiele", href: "/dashboard/matchcenter?tab=RESULTATE" },
        ])}
        headerActions={<ResultateReturnLink href={backHref} testId="sfv-spieldetails-page-back" />}
        summary={
          <SpieldetailsSummaryHeader
            brief={loaded.matchBrief}
            goals={[]}
            testId="sfv-spieldetails-page-header"
            className="w-full"
          />
        }
      >
        <div
          className="min-w-0 max-w-full space-y-4"
          data-testid="sfv-spieldetails-page-panel"
        >
          <SfvSpieldetailsSurface
            matchId={matchId}
            enabled
            matchBrief={loaded.matchBrief}
            ownSide={loaded.ownSide}
            autoLoad
            showSummaryHeader={false}
            testId="sfv-spieldetails-page"
          />
        </div>
      </DetailPagePattern>
    </PageShell>
  );
}