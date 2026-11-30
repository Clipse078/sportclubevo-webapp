import { notFound } from "next/navigation";
import Link from "next/link";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { requireAnyPermission } from "@/lib/permissions/require-any-permission";
import { getActiveTenant } from "@/lib/tenants/active-tenant";
import { getTenantClubCrestUrlCached } from "@/lib/server/request-cache";
import { loadSfvSpieldetailsPage } from "@/lib/matchcenter/load-sfv-spieldetails-page.server";
import { resolveSpieldetailsBackHref } from "@/lib/matchcenter/sfv-spieldetails-href";
import SpieldetailsAccessDenied from "@/components/admin/matchcenter/SpieldetailsAccessDenied";
import SfvSpieldetailsSurface from "@/components/admin/matchcenter/SfvSpieldetailsSurface";
import { PageShell } from "@/components/ui/page/PageShell";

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

  return (
    <PageShell fullWidth>
      <div className="mx-auto max-w-3xl space-y-4 py-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0 space-y-1">
            <p className="text-xs font-medium uppercase tracking-wide text-[var(--muted)]">SFV Spieldetails</p>
            <h1 className="truncate text-xl font-semibold text-[var(--foreground)]">{title}</h1>
          </div>
          <Link
            href={backHref}
            className="shrink-0 text-sm font-medium text-[var(--sce-primary)] underline-offset-2 hover:underline"
            data-testid="sfv-spieldetails-page-back"
          >
            Zurück zu Resultate
          </Link>
        </div>

        <div
          className="min-w-0 max-w-full rounded-xl border border-[var(--border)]/70 bg-[var(--surface-1)] px-3 py-3 sm:px-4"
          data-testid="sfv-spieldetails-page-panel"
        >
          <SfvSpieldetailsSurface
            matchId={matchId}
            enabled
            matchBrief={loaded.matchBrief}
            ownSide={loaded.ownSide}
            autoLoad
            testId="sfv-spieldetails-page"
          />
        </div>
      </div>
    </PageShell>
  );
}