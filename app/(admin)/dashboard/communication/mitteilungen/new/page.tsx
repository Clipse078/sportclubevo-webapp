import { notFound } from "next/navigation";
import { communicationIsDraftOnly } from "@/lib/communication/acceptance-draft-policy";
import ClubCommunicationComposer from "@/components/admin/communication/club/ClubCommunicationComposer";
import { CommunicationContentSurface } from "@/components/admin/communication/shared/CommunicationContentSurface";
import { FormPagePattern } from "@/components/ui/patterns";
import { PageShell } from "@/components/ui/page";
import { requireAnyPermission } from "@/lib/permissions/require-any-permission";
import { CLUB_COMMUNICATION_SEND_ROUTE_PERMISSIONS } from "@/lib/communication/club/route-access";
import { getActiveTenant } from "@/lib/tenants/active-tenant";
import { requireClubCommunicationSend } from "@/lib/communication/club/club-communication-authorization";
import { bootstrapMitteilungComposer } from "@/lib/communication/club/mitteilung-composer-bootstrap";

export const dynamic = "force-dynamic";

export default async function NewClubMitteilungPage() {
  const session = await requireAnyPermission(CLUB_COMMUNICATION_SEND_ROUTE_PERMISSIONS);
  const tenant = await getActiveTenant();
  if (!tenant) notFound();

  await requireClubCommunicationSend({
    tenantId: tenant.id,
    tenantKey: tenant.key,
    userId: session.user.id,
  });

  const composer = await bootstrapMitteilungComposer({
    tenantId: tenant.id,
    tenantKey: tenant.key,
    userId: session.user.id,
    tenantTimezone: tenant.timezone,
  });

  return (
    <PageShell>
      <FormPagePattern
        eyebrow="Kommunikation"
        breadcrumbs={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Kommunikation", href: "/dashboard/communication" },
          { label: "Versand", href: "/dashboard/communication/mitteilungen" },
          { label: "Neu" },
        ]}
        title="Neue Nachricht"
        description="Vereinsinformation vorbereiten und die Zielgruppe prüfen."
      >
        <CommunicationContentSurface>
          <ClubCommunicationComposer
            targetGroups={composer.targetGroups}
            tenantTimezone={composer.tenantTimezone}
            templateOptions={composer.templateOptions}
            tenantId={composer.tenantId}
            requireExplicitAudience
            draftOnly={communicationIsDraftOnly()}
          />
        </CommunicationContentSurface>
      </FormPagePattern>
    </PageShell>
  );
}
