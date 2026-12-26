import Link from "next/link";
import { SceIcon } from "@/components/design-system/icons/SceIcon";
import { getRuntimeEnvironment } from "@/lib/env";
import CommunicationInboxWorkspace from "@/components/admin/communication/inbox/CommunicationInboxWorkspace";
import { CommunicationContentSurface } from "@/components/admin/communication/shared/CommunicationContentSurface";
import { SceWorkspaceChrome } from "@/components/sce/workspace/SceWorkspaceChrome";
import { PageShell } from "@/components/ui/page";
import {
  INBOX_MANAGE_PERMISSIONS,
  INBOX_REPLY_PERMISSIONS,
  INBOX_SETTINGS_PERMISSIONS,
  INBOX_VIEW_PERMISSIONS,
} from "@/lib/communication/inbox/authorization";
import { requireAnyPermission } from "@/lib/permissions/require-any-permission";
import { getRequestEffectivePermissions } from "@/lib/permissions/request-effective-permissions";
import { getActiveTenantId } from "@/lib/tenants/active-tenant";

export const dynamic = "force-dynamic";

function tenantHasAnyPermission(
  tenantPermissions: readonly string[],
  required: readonly string[],
): boolean {
  return required.some((permission) => tenantPermissions.includes(permission));
}

export default async function CommunicationInboxPage() {
  const session = await requireAnyPermission(INBOX_VIEW_PERMISSIONS);
  const tenantId = await getActiveTenantId();
  const effective = await getRequestEffectivePermissions(
    session.user.id,
    tenantId ?? undefined,
  );
  const tenantPermissions = effective.tenant ?? [];

  const stage = getRuntimeEnvironment().isAcceptance;
  const canSettings = tenantHasAnyPermission(tenantPermissions, INBOX_SETTINGS_PERMISSIONS);
  const canReply = !stage && tenantHasAnyPermission(tenantPermissions, INBOX_REPLY_PERMISSIONS);
  const canManage = tenantHasAnyPermission(tenantPermissions, INBOX_MANAGE_PERMISSIONS);

  const settingsAction = canSettings ? (
    <Link
      href="/dashboard/communication/inbox/settings"
      className="fca-button-secondary inline-flex min-h-11 items-center gap-2 px-3 text-sm"
    >
      <SceIcon name="settings" artwork="tulip" size={18} />
      Postfach-Einstellungen
    </Link>
  ) : undefined;

  return (
    <PageShell className="flex min-h-0 flex-col gap-6 overflow-hidden lg:flex-1 lg:pb-6">
      <SceWorkspaceChrome
        className="flex min-h-0 flex-1 flex-col overflow-hidden"
        breadcrumbs={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Kommunikation", href: "/dashboard/communication" },
          { label: "Posteingang" },
        ]}
        header={{
          title: "Posteingang",
          description: stage ? "Versand auf STAGE gesperrt." : "Nachrichten und Antworten bearbeiten.",
          descriptionTestId: "inbox-description",
          className: stage ? undefined : "max-sm:[&_[data-testid=inbox-description]]:sr-only",
          secondaryActions: settingsAction,
        }}
        contentClassName="flex min-h-0 flex-1 flex-col overflow-hidden"
      >
        <CommunicationContentSurface
          padded={false}
          className="flex min-h-0 flex-1 flex-col overflow-hidden p-3 md:p-5"
        >
          <CommunicationInboxWorkspace
            key={JSON.stringify([tenantId, session.user.id, canReply])}
            tenantId={tenantId}
            currentUserId={session.user.id}
            canReply={canReply}
            canManage={canManage}
            canSettings={canSettings}
          />
        </CommunicationContentSurface>
      </SceWorkspaceChrome>
    </PageShell>
  );
}
