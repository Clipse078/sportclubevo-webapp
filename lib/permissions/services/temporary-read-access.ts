import type { Prisma } from "@prisma/client";
import { features } from "../access-matrix";
import { readFreshRecordPermissions } from "./effective-permission-resolver";

// For server-side read checks only. Do not use these grants as a role baseline,
// export permission, delegation ceiling or authority for a write operation.
// Requires the reviewed temporary-grant schema. Call inside one serializable
// transaction and never cache the result across requests.
export async function readTemporaryAccessSnapshot(
  tx: Prisma.TransactionClient,
  input: { tenantId: string; tenantKey: string; userId: string },
) {
  const permanent = await readFreshRecordPermissions(tx, input);
  if (!permanent) return null;
  // Read the exact instant independently of the driver and session time zone.
  const rows = await tx.$queryRaw<{ key: string; until: number }[]>`
    SELECT g.key, FLOOR(EXTRACT(EPOCH FROM MAX(g."expiresAt")) * 1000)::float8 AS "until"
    FROM "CurrentTemporaryMemberGrant" g
    WHERE g."tenantId" = ${input.tenantId} AND g."userId" = ${input.userId}
    GROUP BY g.key ORDER BY g.key
  `;
  const additional = rows.filter(row => features.some(feature => feature.read === row.key) &&
    !permanent.tenant.includes(row.key) && Number.isSafeInteger(row.until) && Number.isFinite(new Date(row.until).getTime()));
  return {
    readKeys: features.filter(feature => permanent.tenant.includes(feature.read) ||
      additional.some(row => row.key === feature.read)).map(feature => feature.read),
    temporary: additional.map(row => ({ key: row.key, expiresAt: new Date(row.until).toISOString() })),
  };
}
