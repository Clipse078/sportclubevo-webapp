import type { PrismaClient } from "@prisma/client";
import { readFreshRecordSources } from "@/lib/permissions/services/effective-permission-resolver";
import type { PermissionKey } from "@/lib/permissions/permissions";
import type { ConsentWriteAccess } from "./write-service";

type Db = Pick<PrismaClient, "person" | "tenantMembership" | "userRole" | "userPermissionOverride">;
export type ConsentSessionIdentity = { id: string; effectiveUserId?: string | null; isImpersonating?: boolean };

/** Session identity is not authority. Authorize only the exact current linked
 * person and tenant-wide canonical grants, including explicit overrides. */
export async function loadConsentSessionActor(
  db: Db, tenantId: string, user: ConsentSessionIdentity | null | undefined, keys: readonly PermissionKey[],
): Promise<ConsentWriteAccess | null> {
  if (!tenantId || !user?.id || user.isImpersonating ||
      (user.effectiveUserId && user.effectiveUserId !== user.id) || !keys.length) return null;
  const people = await db.person.findMany({
    where: { tenantId, userId: user.id, isActive: true, user: { isActive: true }, tenant: { status: "ACTIVE" } },
    take: 2, select: { id: true, tenant: { select: { key: true } } },
  });
  if (people.length !== 1) return null;
  const person = people[0];
  const rights = await readFreshRecordSources(db, { tenantId, tenantKey: person.tenant.key, userId: user.id });
  if (!rights || !keys.every(key => !rights.denied.has(key) && (rights.tenant.includes(key) || rights.platform.includes(key)))) return null;
  return { tenantId, actorPersonId: person.id };
}
