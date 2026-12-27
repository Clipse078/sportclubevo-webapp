import "server-only";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { readFreshRecordSources } from "@/lib/permissions/services/effective-permission-resolver";
import { clubEventAudienceCapabilities } from "./club-event-participation-audience-policy";

type PermissionDb = Pick<Prisma.TransactionClient, "tenant" | "tenantMembership" | "userRole" | "userPermissionOverride">;

export async function readLiveClubEventAudienceAccess(
  tenantId: string,
  actorUserId: string,
  db: PermissionDb = prisma,
) {
  const tenant = await db.tenant.findFirst({
    where: { id: tenantId, status: "ACTIVE" }, select: { key: true },
  });
  if (!tenant) return { canView: false, canManage: false };
  const snapshot = await readFreshRecordSources(db, { tenantId, tenantKey: tenant.key, userId: actorUserId });
  return snapshot ? clubEventAudienceCapabilities(snapshot) : { canView: false, canManage: false };
}

export class ClubEventAudienceAccessError extends Error {
  constructor() { super("AUDIENCE_FORBIDDEN"); }
}

export async function assertClubEventAudienceManage(tenantId: string, actorUserId: string, db: PermissionDb) {
  if (!(await readLiveClubEventAudienceAccess(tenantId, actorUserId, db)).canManage) {
    throw new ClubEventAudienceAccessError();
  }
}
