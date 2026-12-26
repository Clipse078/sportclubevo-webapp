import { auth } from "@/auth";
import { getRequestEffectivePermissions } from "@/lib/permissions/request-effective-permissions";
import { resolveCommunicationHubCapabilityAccess } from "@/lib/communication/hub-access";
import { tenantPermissionsIncludeDirectMessageSend } from "@/lib/communication/direct/route-access";
import { communicationLinks } from "./workspace-links";
import { WorkspaceNav } from "./WorkspaceNav";
import type { ReactNode } from "react";
import { SCE_DASHBOARD_MODULE_PAGE_SURFACE } from "@/lib/shell/sce-surface-system";

type CommunicationModuleLayoutProps = {
  children: ReactNode;
};

/** Shared Kommunikation module canvas (SCE-COMM-UX-01). */
export default async function CommunicationModuleLayout({
  children,
}: CommunicationModuleLayoutProps) {
  const session = await auth();
  const user = session?.user;
  const permissions = user?.id
    ? await getRequestEffectivePermissions(user.id, user.activeTenantId ?? undefined)
    : null;
  const access = permissions ? resolveCommunicationHubCapabilityAccess(permissions.tenant) : null;
  const links = access ? communicationLinks(access) : [];
  return <div className={SCE_DASHBOARD_MODULE_PAGE_SURFACE}>
    {links.length > 0 && <WorkspaceNav links={links} canCompose={access?.mitteilungenSend}
      canDirect={tenantPermissionsIncludeDirectMessageSend(permissions?.tenant ?? [])} />}
    {children}
  </div>;
}
