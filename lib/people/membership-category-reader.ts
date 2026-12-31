import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";

// Keep catalogue rendering independent of mutation, audit and write policy modules.
export const categorySelect = {
  id: true, name: true, colorHex: true, legacyType: true, archivedAt: true,
  updatedAt: true,
} as const;
export type MembershipCategoryRecord = Prisma.MembershipCategoryGetPayload<{ select: typeof categorySelect }>;

export async function listMembershipCategories(tenantId: string) {
  return prisma.membershipCategory.findMany({
    where: { tenantId }, select: categorySelect,
    orderBy: [{ archivedAt: { sort: "asc", nulls: "first" } }, { name: "asc" }, { id: "asc" }],
  });
}

/** Catalogue usage is only returned to authorized taxonomy managers by the
 * server-rendered catalogue. Count membership records, never people or tariffs. */
export async function listMembershipCategoryUsage(tenantId: string): Promise<Record<string, number>> {
  const rows = await prisma.personMembership.groupBy({
    by: ["categoryId"],
    where: { tenantId, categoryId: { not: null } },
    _count: { _all: true },
  });
  return Object.fromEntries(rows.flatMap(row => row.categoryId ? [[row.categoryId, row._count._all] as const] : []));
}
