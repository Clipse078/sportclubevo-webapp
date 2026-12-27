import CommunicationMailboxSettingsForm from "@/components/admin/communication/inbox/CommunicationMailboxSettingsForm";
import { CommunicationContentSurface } from "@/components/admin/communication/shared/CommunicationContentSurface";
import { FormPagePattern } from "@/components/ui/patterns";
import { PageShell } from "@/components/ui/page";
import { listCommunicationCenterMailboxes } from "@/lib/communication/inbox/mailbox-service";
import { requireAnyPermission } from "@/lib/permissions/require-any-permission";
import { INBOX_SETTINGS_PERMISSIONS } from "@/lib/communication/inbox/route-access";
import { getActiveTenant } from "@/lib/tenants/active-tenant";
import { notFound } from "next/navigation";
import { getRequestCommunicationWorkspaceAccess } from "@/lib/communication/request-workspace-access";

export const dynamic = "force-dynamic";

export default async function CommunicationInboxSettingsPage() {
  const session = await requireAnyPermission(INBOX_SETTINGS_PERMISSIONS);
  const tenant = await getActiveTenant();
  if (!tenant) notFound();
  const access = await getRequestCommunicationWorkspaceAccess(session.user.id, tenant.id, tenant.key);
  if (!access?.mailboxSettings) notFound();

  const mailboxes = await listCommunicationCenterMailboxes(tenant.id);

  return (
    <PageShell>
      <FormPagePattern
        eyebrow="Kommunikation"
        breadcrumbs={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Kommunikation", href: "/dashboard/communication" },
          { label: "Posteingang", href: "/dashboard/communication/inbox" },
          { label: "Postfach-Einstellungen" },
        ]}
        title="Postfach-Einstellungen"
        description="Übersicht bestehender E-Mail-Verbindungen."
      >
        <CommunicationContentSurface>
          <CommunicationMailboxSettingsForm
            initialMailboxes={mailboxes.map((mailbox) => ({
              id: mailbox.id,
              displayName: mailbox.displayName,
              emailAddress: mailbox.emailAddress,
              status: mailbox.status,
              hasCredential: mailbox.hasCredential,
              lastSyncErrorMessage: mailbox.lastSyncErrorMessage,
              lastSyncSuccessAt: mailbox.lastSyncSuccessAt?.toISOString() ?? null,
            }))}
          />
        </CommunicationContentSurface>
      </FormPagePattern>
    </PageShell>
  );
}
