import { auth } from "@/auth";
import { getRequestCommunicationWorkspaceAccess } from "@/lib/communication/request-workspace-access";
import { getActiveTenant } from "@/lib/tenants/active-tenant";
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
  const tenant = user?.id ? await getActiveTenant() : null;
  const workspace = user?.id && tenant
    ? await getRequestCommunicationWorkspaceAccess(user.id, tenant.id, tenant.key)
    : null;
  const access = workspace?.access;
  const links = access ? communicationLinks(access) : [];
  return <div className={SCE_DASHBOARD_MODULE_PAGE_SURFACE}>
    {(links.length > 0 || access?.vorlagen || access?.emailSender) && <WorkspaceNav links={links} canCompose={access?.mitteilungenSend}
      canDirect={tenantPermissionsIncludeDirectMessageSend(workspace?.tenantPermissions ?? [])} />}
    {children}
  </div>;
}
