import type { PrismaClient } from "@prisma/client";
import { cache } from "react";
import { activeTenantMembershipWhere } from "@/lib/auth/active-tenant-membership";

// Request-local only. Keep the database identity in the key as well as the
// effective user and tenant. Never substitute a JWT or a previous request.
export const getActiveRenderMembership = cache(async (
  db: PrismaClient, userId: string, tenantId: string,
) => {
  if (!userId || !tenantId) return null;
  const started = performance.now();
  const row = await db.tenantMembership.findFirst({
    where: activeTenantMembershipWhere(userId, tenantId),
    select: { id: true, tenant: { select: { key: true } } },
  });
  if (process.env.VERCEL_ENV === "preview" && performance.now() - started >= 100) {
    console.info("[SCE-MEMBERSHIP]", { elapsedMs: Math.round(performance.now() - started) });
  }
  return row;
});
