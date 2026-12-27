import "server-only";
import { cache } from "react";
import { prisma } from "@/lib/db/prisma";
import { readFreshRecordSources } from "@/lib/permissions/services/effective-permission-resolver";
import { resolveLiveCommunicationHubCapabilityAccess } from "./hub-access";
import { canViewInboxMailboxSettings, inboxOperationCapabilities } from "./inbox/authorization";
import { directMessageScope } from "./direct/route-access";

/** Request-local presentation snapshot; destination routes and APIs still
 * authorize their own records. Null means the exact active membership failed. */
export const getRequestCommunicationWorkspaceAccess = cache(async (
  userId: string, tenantId: string, tenantKey: string,
) => {
  const snapshot = await readFreshRecordSources(prisma, { userId, tenantId, tenantKey });
  if (!snapshot) return null;
  return {
    tenantPermissions: snapshot.tenant,
    inboxOperations: inboxOperationCapabilities(snapshot),
    mailboxSettings: canViewInboxMailboxSettings(snapshot),
    directMessageScope: directMessageScope(snapshot),
    access: resolveLiveCommunicationHubCapabilityAccess(snapshot),
  };
});
