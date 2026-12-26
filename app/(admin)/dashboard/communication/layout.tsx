import { auth } from "@/auth";
import { getRequestEffectivePermissions } from "@/lib/permissions/request-effective-permissions";
import { resolveCommunicationHubCapabilityAccess } from "@/lib/communication/hub-access";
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
  const links = permissions ? communicationLinks(resolveCommunicationHubCapabilityAccess(permissions.tenant)) : [];
  return <div className={SCE_DASHBOARD_MODULE_PAGE_SURFACE}>
    {links.length > 0 && <WorkspaceNav links={links} />}
    {children}
  </div>;
}
