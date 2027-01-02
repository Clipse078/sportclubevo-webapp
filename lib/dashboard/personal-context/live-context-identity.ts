import type { PrismaClient } from "@prisma/client";

type LiveContextIdentity = {
  membershipId: string;
  personId: string | null;
};

/** One live statement, not a cached grant. Match the canonical active membership
 * and active same-tenant optional Person at the same statement snapshot.
 * TenantMembership(tenantId,userId) and Person(userId) are unique. */
export async function readLivePersonalContextIdentity(
  db: Pick<PrismaClient, "$queryRaw">,
  userId: string,
  tenantId: string,
  expectedMembershipId?: string,
): Promise<LiveContextIdentity | null> {
  if (!userId || !tenantId || expectedMembershipId === "") return null;
  const rows = await db.$queryRaw<LiveContextIdentity[]>`
    SELECT m."id" AS "membershipId", p."id" AS "personId"
    FROM "TenantMembership" m
    JOIN "User" u ON u."id" = m."userId" AND u."isActive" = true
    JOIN "Tenant" t ON t."id" = m."tenantId" AND t."status" = 'ACTIVE'
    LEFT JOIN "Person" p ON p."tenantId" = m."tenantId" AND p."userId" = m."userId" AND p."isActive" = true
    WHERE m."userId" = ${userId} AND m."tenantId" = ${tenantId} AND m."isActive" = true
      AND m."id" = COALESCE(${expectedMembershipId ?? null}::text, m."id")
  `;
  if (!Array.isArray(rows) || rows.length !== 1) return null;
  const row = rows[0];
  if (!row || typeof row.membershipId !== "string" || !row.membershipId ||
      (expectedMembershipId !== undefined && row.membershipId !== expectedMembershipId) ||
      !(row.personId === null || (typeof row.personId === "string" && row.personId))) return null;
  return { membershipId: row.membershipId, personId: row.personId };
}
