import { redirect } from "next/navigation";
import { PageShell } from "@/components/ui/page";
import { ListPagePattern } from "@/components/ui/patterns";
import { SponsorOrganisationCreateForm } from "@/components/admin/sponsoring/SponsorOrganisationCreateForm";
import { listActiveSponsorCategories, listSponsorLabelsForTenant } from "@/lib/sponsoring/sponsor-organisation-service";
import { requireSponsorRouteAccess } from "@/lib/sponsoring/sponsor-route-access";

export const dynamic = "force-dynamic";

export default async function NewSponsorOrganisationPage() {
  const access = await requireSponsorRouteAccess();
  if (!access.authorization.canManageSponsorData) {
    redirect("/dashboard/sponsoring");
  }

  const [categories, labelOptions] = await Promise.all([
    listActiveSponsorCategories(access.tenant.id), listSponsorLabelsForTenant(access.tenant.id),
  ]);

  return (
    <PageShell fullWidth>
      <ListPagePattern
        eyebrow="Sponsoring"
        title="Neuer Sponsor"
        description="Kontakte, Logo und Verträge kannst du nach dem Anlegen ergänzen."
        breadcrumbs={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Sponsoring", href: "/dashboard/sponsoring" },
          { label: "Neu" },
        ]}
      >
        <SponsorOrganisationCreateForm categories={categories} labelOptions={labelOptions} />
      </ListPagePattern>
    </PageShell>
  );
}