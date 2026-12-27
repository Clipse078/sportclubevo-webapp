import "server-only";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { inboxOperationCapabilities } from "@/lib/communication/inbox/authorization";
import { CommunicationCenterError } from "@/lib/communication/inbox/errors";
import { readFreshRecordSources } from "@/lib/permissions/services/effective-permission-resolver";

type InboxPermissionDb = Pick<Prisma.TransactionClient,
  "tenant" | "tenantMembership" | "userRole" | "userPermissionOverride">;

/** Bypass the request presentation cache for sensitive operations. Tenant and
 * actor must be exact and active; a platform key alone cannot authorize reply. */
export async function readLiveInboxOperations(tenantId: string, userId: string, db: InboxPermissionDb = prisma) {
  const tenant = await db.tenant.findFirst({
    where: { id: tenantId, status: "ACTIVE" }, select: { key: true },
  });
  if (!tenant) return null;
  const snapshot = await readFreshRecordSources(db, { tenantId, tenantKey: tenant.key, userId });
  return snapshot ? inboxOperationCapabilities(snapshot) : null;
}

export async function assertCurrentInboxReplyPermission(tenantId: string, userId: string, db: InboxPermissionDb = prisma) {
  if (!(await readLiveInboxOperations(tenantId, userId, db))?.canReply) {
    throw new CommunicationCenterError("FORBIDDEN", "Antwort nicht erlaubt.");
  }
}
