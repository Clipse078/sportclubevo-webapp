import Link from "next/link";
import { requireAnyPermission } from "@/lib/permissions/require-any-permission";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { requireTenantContextForSlug } from "@/lib/tenants/active-tenant";
import { listClubMeldungen } from "@/lib/club-meldungen/queries";
import { CLUB_MELDUNG_WORKSPACE_COPY } from "@/lib/club-meldungen/copy";
import ClubMeldungSchemaUnavailable from "@/components/admin/club-meldungen/ClubMeldungSchemaUnavailable";
import { isClubMeldungSchemaReady } from "@/lib/club-meldungen/schema-ready";
import { PageShell } from "@/components/ui/page";
import { ListPagePattern } from "@/components/ui/patterns";

type Props = { params: Promise<{ tenantSlug: string }> };

export default async function TenantAnliegenHomePage({ params }: Props) {
  const { tenantSlug } = await params;
  const tenant = await requireTenantContextForSlug(tenantSlug);
  const session = await requireAnyPermission([PERMISSIONS.MELDUNGEN_SUBMIT], tenant.id);
  const actorUserId = session.user.effectiveUserId ?? session.user.id;

  const schemaReady = await isClubMeldungSchemaReady();
  if (!schemaReady) {
    return (
      <PageShell fullWidth>
        <ListPagePattern
          eyebrow="Vereinsbetrieb"
          title={CLUB_MELDUNG_WORKSPACE_COPY.reporterListTitle}
          description="Eigene Meldungen einsehen und Rückmeldungen des Vereins verfolgen."
          breadcrumbs={[
            { label: "Anliegen", href: `/tenant/${tenantSlug}/anliegen` },
            { label: CLUB_MELDUNG_WORKSPACE_COPY.reporterListTitle },
          ]}
        >
          <ClubMeldungSchemaUnavailable />
        </ListPagePattern>
      </PageShell>
    );
  }

  const items = await listClubMeldungen({
    tenantId: tenant.id,
    view: "reporter",
    actorUserId,
    canViewAll: false,
  });

  return (
    <PageShell fullWidth>
      <ListPagePattern
        eyebrow="Vereinsbetrieb"
        title={CLUB_MELDUNG_WORKSPACE_COPY.reporterListTitle}
        description="Eigene Meldungen einsehen und Rückmeldungen des Vereins verfolgen."
        breadcrumbs={[
          { label: "Anliegen", href: `/tenant/${tenantSlug}/anliegen` },
          { label: CLUB_MELDUNG_WORKSPACE_COPY.reporterListTitle },
        ]}
      >
        <div className="mx-auto flex w-full max-w-2xl flex-col gap-4">
          <Link
            href={`/tenant/${tenantSlug}/anliegen/melden`}
            className="sce-button-primary inline-flex min-h-11 w-fit max-w-full items-center rounded-xl px-4 py-2 text-sm font-medium"
          >
            Anliegen melden
          </Link>
          {items.length === 0 ? (
            <p className="sce-type-body rounded-2xl border border-dashed border-[var(--border)] p-6 text-center text-[var(--text-2)]">Noch keine eigenen Meldungen.</p>
          ) : (
            <ul className="divide-y divide-[var(--border)] overflow-hidden rounded-2xl [overflow-wrap:anywhere] border border-[var(--border)] bg-[var(--surface)]">
              {items.map((item) => (
                <li key={item.id}>
                  <Link
                    href={`/tenant/${tenantSlug}/anliegen/${item.id}`}
                    className="block px-4 py-4 hover:bg-[var(--surface-2)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--sce-primary)]"
                  >
                    <span className="font-mono text-xs text-[var(--text-2)]">{item.caseNumber}</span>
                    <p className="sce-type-section-title mt-1 font-semibold text-[var(--foreground)]">{item.subject}</p>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      </ListPagePattern>
    </PageShell>
  );
}