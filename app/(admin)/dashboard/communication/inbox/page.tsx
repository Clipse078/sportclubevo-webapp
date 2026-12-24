import Link from "next/link";
import { Settings2 } from "lucide-react";
import { DIRECT_MESSAGE_SEND_ROUTE_PERMISSIONS } from "@/lib/communication/direct/route-access";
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

  const canSettings = tenantHasAnyPermission(tenantPermissions, INBOX_SETTINGS_PERMISSIONS);
  const canReply = tenantHasAnyPermission(tenantPermissions, INBOX_REPLY_PERMISSIONS);
  const canManage = tenantHasAnyPermission(tenantPermissions, INBOX_MANAGE_PERMISSIONS);
  const canDirectSend = tenantHasAnyPermission(tenantPermissions, DIRECT_MESSAGE_SEND_ROUTE_PERMISSIONS);

  const neueNachrichtAction = canDirectSend ? (
    <Link
      href="/dashboard/communication/inbox/new"
      className="inline-flex items-center gap-2 rounded-lg bg-[var(--sce-primary)] px-4 py-2 text-sm font-semibold text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sce-primary)]"
    >
      Neue Nachricht
    </Link>
  ) : undefined;

  const settingsAction = canSettings ? (
    <Link
      href="/dashboard/communication/inbox/settings"
      className="inline-flex items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-4 py-2 text-sm font-semibold text-[var(--foreground)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sce-primary)]"
    >
      <Settings2 className="h-4 w-4" aria-hidden />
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
          { label: "Kommunikationscenter" },
        ]}
        header={{
          title: "Kommunikationscenter",
          description: "Nachrichten und Antworten zentral bearbeiten.",
          descriptionTestId: "inbox-description",
          className: "max-sm:[&_[data-testid=inbox-description]]:sr-only",
          primaryAction: neueNachrichtAction ?? settingsAction,
          secondaryActions:
            neueNachrichtAction && settingsAction ? settingsAction : undefined,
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
