import type { PrismaClient } from "@prisma/client";
import { cache } from "react";

// Request-local only. Keep the database identity in the key as well as the
// effective user and tenant. Never substitute a JWT or a previous request.
export const getActiveRenderMembership = cache(async (
  db: PrismaClient, userId: string, tenantId: string,
) => {
  if (!userId || !tenantId) return null;
  const started = performance.now();
  const row = process.env.VERCEL_ENV === "preview" && process.env.SCE_SESSION_TRIAL === "1"
    ? await joinedMembership(db, userId, tenantId)
    : await db.tenantMembership.findFirst({
        where: {
          userId, tenantId, isActive: true,
          user: { isActive: true },
          tenant: { status: "ACTIVE" },
        },
        select: { id: true, tenant: { select: { key: true } } },
      });
  if (process.env.VERCEL_ENV === "preview" && performance.now() - started >= 100) {
    console.info("[SCE-MEMBERSHIP]", { elapsedMs: Math.round(performance.now() - started) });
  }
  return row;
});

// Keep the active checks and the tenant key in a single database round trip.
async function joinedMembership(db: PrismaClient, userId: string, tenantId: string) {
  const [row] = await db.$queryRaw<Array<{ id: string; key: string }>>`
    SELECT m.id, t.key
    FROM "TenantMembership" m
    JOIN "User" u ON u.id = m."userId"
    JOIN "Tenant" t ON t.id = m."tenantId"
    WHERE m."userId" = ${userId} AND m."tenantId" = ${tenantId}
      AND m."isActive" AND u."isActive" AND t.status = 'ACTIVE'
    LIMIT 1
  `;
  return row ? { id: row.id, tenant: { key: row.key } } : null;
}
