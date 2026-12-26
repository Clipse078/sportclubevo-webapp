import "server-only";
import { prisma } from "@/lib/db/prisma";
import { INBOX_REPLY_PERMISSIONS } from "@/lib/communication/inbox/authorization";
import { CommunicationCenterError } from "@/lib/communication/inbox/errors";
import { createEffectivePermissionResolver } from "@/lib/permissions/services/effective-permission-resolver";

/** Recheck the route's permission without using its request-scoped permission cache. */
export async function assertCurrentInboxReplyPermission(tenantId: string, userId: string) {
  const { tenant, platform } = await createEffectivePermissionResolver(prisma).getEffectivePermissions({ tenantId, userId });
  if (!INBOX_REPLY_PERMISSIONS.some(key => tenant.includes(key) || platform.includes(key))) {
    throw new CommunicationCenterError("FORBIDDEN", "Antwort nicht erlaubt.");
  }
}
