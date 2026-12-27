import { redirect } from "next/navigation";
import { communicationStart } from "./workspace-links";
import { PageShell } from "@/components/ui/page";
import { SceActionLink } from "@/components/sce/actions/SceActionLink";
import { SceWorkspaceChrome } from "@/components/sce/workspace/SceWorkspaceChrome";
import { CommunicationHubView } from "@/components/admin/communication/hub/CommunicationHubView";
import { requireAnyPermission } from "@/lib/permissions/require-any-permission";
import { getRequestCommunicationWorkspaceAccess } from "@/lib/communication/request-workspace-access";
import { getActiveTenant } from "@/lib/tenants/active-tenant";
import {
  COMMUNICATION_HUB_ROUTE_PERMISSIONS,
} from "@/lib/communication/hub-access";

export const dynamic = "force-dynamic";

export default async function CommunicationPage({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const session = await requireAnyPermission(COMMUNICATION_HUB_ROUTE_PERMISSIONS);
  const tenant = await getActiveTenant();
  if (!tenant) redirect("/dashboard");
  const workspace = await getRequestCommunicationWorkspaceAccess(session.user.id, tenant.id, tenant.key);
  if (!workspace) redirect("/dashboard");
  const { access } = workspace;

  const start = communicationStart(access);
  if (start && (await searchParams).view !== "tools") redirect(start);

  return (
    <PageShell>
      <SceWorkspaceChrome
        breadcrumbs={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Kommunikation" },
        ]}
        header={{
          eyebrow: "Kommunikation",
          title: "Kommunikation",
          description: "Kommunikation mit Mitgliedern, Teams und Partnern zentral steuern.",
          primaryAction: access.mitteilungenSend ? (
            <SceActionLink
              href="/dashboard/communication/mitteilungen/new"
              variant="primary"
              data-sce-action-hierarchy="PRIMARY"
            >
              Neue Nachricht
            </SceActionLink>
          ) : undefined,
          secondaryActions: access.kampagnenSend ? (
            <SceActionLink
              href="/dashboard/communication/kampagnen/new"
              variant="secondary"
              data-sce-action-hierarchy="SECONDARY"
            >
              Neue Kampagne
            </SceActionLink>
          ) : undefined,
        }}
      >
        <CommunicationHubView access={access} />
      </SceWorkspaceChrome>
    </PageShell>
  );
}
