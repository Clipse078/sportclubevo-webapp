import Link from "next/link";
import { Building2 } from "lucide-react";
import { SceActionLink } from "@/components/sce/actions/SceActionLink";
import AdminStatusPill from "@/components/admin/shared/AdminStatusPill";
import { EmptyState, PageShell } from "@/components/ui/page";
import { ListPagePattern } from "@/components/ui/patterns";
import { requireSponsorRouteAccess } from "@/lib/sponsoring/sponsor-route-access";
import { listSponsorOrganisationsForTenant } from "@/lib/sponsoring/sponsor-organisation-service";

export const dynamic = "force-dynamic";

export default async function SponsoringPage() {
  const access = await requireSponsorRouteAccess();
  const organisations = await listSponsorOrganisationsForTenant(access.tenant.id);
  const canManage = access.authorization.canManageSponsorData;

  return (
    <PageShell fullWidth>
      <ListPagePattern
        eyebrow="Sponsoring"
        title="Sponsoring"
        description="Sponsor-Organisationen und Kontakte des aktiven Vereinskontexts."
        breadcrumbs={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Sponsoring" },
        ]}
        headerActions={
          canManage ? (
            <SceActionLink
              href="/dashboard/sponsoring/new"
              variant="primary"
              data-sce-create-flow="page"
            >
              Neuer Sponsor
            </SceActionLink>
          ) : undefined
        }
      >
        {organisations.length === 0 ? (
          <EmptyState
            icon={<Building2 className="h-10 w-10" aria-hidden />}
            heading="Noch keine Sponsoren"
            description="Erfasse die erste Sponsor-Organisation, um Kontakte und Stammdaten zentral zu verwalten."
            action={
              canManage ? (
                <SceActionLink
                  href="/dashboard/sponsoring/new"
                  variant="primary"
                  data-sce-create-flow="page"
                >
                  Ersten Sponsor anlegen
                </SceActionLink>
              ) : undefined
            }
          />
        ) : (
          <ul className="divide-y divide-[var(--border)] rounded-xl border border-[var(--border)] bg-[var(--surface-1)]">
            {organisations.map((org) => (
              <li key={org.id}>
                <Link
                  href={`/dashboard/sponsoring/${org.id}`}
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-4 transition hover:bg-[var(--surface-2)]"
                >
                  <div>
                    <p className="text-sm font-semibold text-[var(--foreground)]">{org.name}</p>
                    <p className="text-xs text-[var(--text-2)]">
                      {org.category?.name ?? "Ohne Kategorie"} · {org._count.contacts} aktive Kontakte
                    </p>
                  </div>
                  <AdminStatusPill
                    tone={org.status === "ACTIVE" ? "success" : "muted"}
                    label={org.status === "ACTIVE" ? "Aktiv" : "Inaktiv"}
                  />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </ListPagePattern>
    </PageShell>
  );
}