import type { PrismaClient } from "@prisma/client";
import { cache } from "react";
import { prisma } from "@/lib/db/prisma";

type Profile = { firstName: string; lastName: string; imageUrl: string | null };
type Projection = { profile: Profile | null; capable: boolean };
type Row = Profile & { capable: boolean };

/** A display profile and cheap navigation hint only. Never use this for
 * participation row access or to establish a guardian/payer authority.
 * The exact user/tenant predicates match the previous two separate reads.
 */
export async function readRenderLinkedPerson(
  db: Pick<PrismaClient, "$queryRaw">, tenantId: string, userId: string,
): Promise<Projection> {
  if (!tenantId || !userId) return { profile: null, capable: false };
  const rows = await db.$queryRaw<Row[]>`
    SELECT p."firstName", p."lastName", p."imageUrl",
      (EXISTS (
        SELECT 1 FROM "GuardianRelationship" gr
        WHERE gr."tenantId" = ${tenantId} AND gr."guardianPersonId" = p."id"
      ) OR EXISTS (
        SELECT 1 FROM "PlayerSquadMember" psm
        INNER JOIN "TeamSeason" ts ON ts."id" = psm."teamSeasonId"
        INNER JOIN "Team" t ON t."id" = ts."teamId"
        WHERE psm."personId" = p."id"
          AND ts."status" = 'ACTIVE'::"TeamSeasonStatus"
          AND t."tenantId" = ${tenantId}
      )) AS capable
    FROM "Person" p
    WHERE p."userId" = ${userId} AND p."tenantId" = ${tenantId}
  `;
  const row = rows[0];
  if (!row) return { profile: null, capable: false };
  if (rows.length !== 1 || typeof row.capable !== "boolean" ||
      typeof row.firstName !== "string" || typeof row.lastName !== "string" ||
      (row.imageUrl !== null && typeof row.imageUrl !== "string")) {
    throw Error("Invalid render linked person projection");
  }
  const firstName = row.firstName.trim();
  return {
    profile: firstName ? { firstName, lastName: row.lastName.trim(), imageUrl: row.imageUrl } : null,
    capable: row.capable,
  };
}

// Same primitive keys for shell, inbox and greeting; React owns the request
// lifetime. No global cache, external identity lookup or mutation authority.
export const getRenderLinkedPerson = cache((tenantId: string, userId: string) =>
  readRenderLinkedPerson(prisma, tenantId, userId),
);
