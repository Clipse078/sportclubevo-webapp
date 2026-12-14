import { cache } from "react";
import { prisma } from "@/lib/db/prisma";

// Share only within one server render. Both guards require a live user,
// an active tenant and the exact same membership. Never cache a role decision.
export const getRequestActiveMembership = cache(async (userId: string, tenantId: string) =>
  prisma.tenantMembership.findFirst({
    where: {
      tenantId,
      userId,
      isActive: true,
      tenant: { status: "ACTIVE" },
      user: { isActive: true },
    },
    select: { id: true },
  }),
);
