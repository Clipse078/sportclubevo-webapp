import type { PrismaClient } from "@prisma/client";
import { features } from "../access-matrix";

type SessionIdentity = {
  id: string;
  activeTenantId: string | null;
  activeMembershipId: string | null;
  actorUserId?: string;
  effectiveUserId?: string;
  isImpersonating?: boolean;
};

// Presentation hint only. Never return keys, use this as authorisation or
// extend JWT lifetime. The database view independently filters each read.
export async function nextTemporaryReadRefresh(db: PrismaClient, user: SessionIdentity) {
  if (process.env.NODE_ENV !== "test" || process.env.SCE_TEMPORARY_READ_REHEARSAL !== "1") return null;
  const { id, activeTenantId, activeMembershipId } = user;
  if (!id || !activeTenantId || !activeMembershipId || user.isImpersonating ||
      (user.actorUserId && user.actorUserId !== id) ||
      (user.effectiveUserId && user.effectiveUserId !== id)) return null;

  // Overlapping grants to the same feature end at the last deadline.
  // Across different features refresh at the first change, then re-evaluate.
  const rows = await db.$queryRaw<{ key: string; remaining: number }[]>`
    SELECT g.key, CEIL(EXTRACT(EPOCH FROM (MAX(g."expiresAt") - statement_timestamp())) * 1000)::float8 AS remaining
    FROM "CurrentTemporaryMemberGrant" g
    WHERE g."tenantId" = ${activeTenantId} AND g."membershipId" = ${activeMembershipId} AND g."userId" = ${id}
    GROUP BY g.key`;
  const delays = rows.filter(row => features.some(feature => feature.read === row.key) &&
    Number.isSafeInteger(row.remaining) && row.remaining > 0).map(row => row.remaining);
  return delays.length ? Math.min(...delays, 2_147_483_647) : null;
}
