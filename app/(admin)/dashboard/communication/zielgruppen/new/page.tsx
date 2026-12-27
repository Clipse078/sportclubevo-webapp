import { hasZielgruppeMutationAuthority,zielgruppeActorFromSession } from "@/lib/communication/zielgruppen/mutation-authority";
import { prisma } from "@/lib/db/prisma";
import { notFound } from "next/navigation";
import ZielgruppeManagementForm from "@/components/admin/communication/zielgruppen/ZielgruppeManagementForm";
import { CommunicationContentSurface } from "@/components/admin/communication/shared/CommunicationContentSurface";
import { FormPagePattern } from "@/components/ui/patterns";
import { PageShell } from "@/components/ui/page";
import { requireAnyPermission } from "@/lib/permissions/require-any-permission";
import { getActiveTenant } from "@/lib/tenants/active-tenant";
import { ZIELGRUPPEN_MANAGE_ROUTE_PERMISSIONS } from "@/lib/communication/zielgruppen/route-access";

export default async function NewCommunicationZielgruppePage() {
  const session = await requireAnyPermission(ZIELGRUPPEN_MANAGE_ROUTE_PERMISSIONS);
  const tenant = await getActiveTenant();
  if (!tenant) notFound();
  const actor = zielgruppeActorFromSession(session.user, tenant.key);
  if (!actor || !await hasZielgruppeMutationAuthority(prisma,tenant.id,actor)) notFound();

  return (
    <PageShell>
      <FormPagePattern
        eyebrow="Kommunikation"
        breadcrumbs={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Kommunikation", href: "/dashboard/communication" },
          { label: "Zielgruppen", href: "/dashboard/communication/zielgruppen" },
          { label: "Neu" },
        ]}
        title="Neue Zielgruppe"
        description="Bestimme, wer zu dieser Zielgruppe gehört."
      >
        <CommunicationContentSurface>
          <ZielgruppeManagementForm mode="create" />
        </CommunicationContentSurface>
      </FormPagePattern>
    </PageShell>
  );
}
