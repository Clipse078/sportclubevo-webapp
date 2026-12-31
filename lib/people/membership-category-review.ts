import "server-only";

import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { readFreshRecordPermissions } from "@/lib/permissions/services/effective-permission-resolver";
import { LEGACY_MEMBERSHIP_CLASSES, type LegacyMembershipClass } from "./membership-category-policy";
import { MEMBERSHIP_CATEGORY_MANAGE_PERMISSIONS } from "./membership-category-service";
import { activeMembershipOnDay, membershipDayForTenant } from "./membership-validation";

export type MembershipCategoryReviewRow = {
  legacyType: LegacyMembershipClass;
  current: number;
  unclassified: number;
  archived: number;
};
export type MembershipCategoryReviewResult = {
  day: string;
  rows: MembershipCategoryReviewRow[];
};

export async function readMembershipCategoryReview(
  tenantId: string,
  userId: string,
  now = new Date(),
): Promise<MembershipCategoryReviewResult | null> {
  return prisma.$transaction(async tx => {
    const tenant = await tx.tenant.findFirst({
      where: { id: tenantId, status: "ACTIVE" },
      select: { key: true, timezone: true },
    });
    if (!tenant) return null;

    const rights = await readFreshRecordPermissions(tx, { tenantId, tenantKey: tenant.key, userId });
    if (!rights || !MEMBERSHIP_CATEGORY_MANAGE_PERMISSIONS.every(key => rights.tenant.includes(key))) return null;

    const day = membershipDayForTenant(now, tenant.timezone);
    const scope: Prisma.PersonMembershipWhereInput = {
      tenantId,
      person: { tenantId, isActive: true },
      ...activeMembershipOnDay(day),
    };
    const countClasses = async (where: Prisma.PersonMembershipWhereInput) => {
      const counts = await tx.personMembership.groupBy({
        by: ["membershipType"], where, _count: { _all: true },
      });
      return new Map(counts.map(row => [row.membershipType, row._count._all]));
    };
    const [current, unclassified, archived] = await Promise.all([
      countClasses(scope),
      countClasses({ ...scope, categoryId: null }),
      countClasses({ ...scope, category: { is: { tenantId, archivedAt: { not: null } } } }),
    ]);

    return {
      day,
      rows: LEGACY_MEMBERSHIP_CLASSES.map(({ value }) => ({
        legacyType: value,
        current: current.get(value) ?? 0,
        unclassified: unclassified.get(value) ?? 0,
        archived: archived.get(value) ?? 0,
      })),
    };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
}


// Explicit record review is separate from the aggregate overview. Only
// current unresolved memberships in the authenticated tenant are disclosed.
export type MembershipLegacyReviewFilter = "all" | "unclassified" | "archived";
export type MembershipLegacyReviewRecord = {
  id: string;
  personId: string;
  personName: string;
  legacyType: LegacyMembershipClass;
  category: { id: string; name: string } | null;
  startsAt: string;
  endsAt: string | null;
  updatedAt: string;
};
export type MembershipLegacyRecordPage = {
  day: string;
  records: MembershipLegacyReviewRecord[];
  next: string | null;
};
const REVIEW_PAGE_SIZE = 25;

export async function readMembershipLegacyRecords(
  tenantId: string,
  userId: string,
  filter: MembershipLegacyReviewFilter,
  after: string | null,
  now = new Date(),
): Promise<MembershipLegacyRecordPage | null> {
  return prisma.$transaction(async tx => {
    const tenant = await tx.tenant.findFirst({
      where: { id: tenantId, status: "ACTIVE" },
      select: { key: true, timezone: true },
    });
    if (!tenant) return null;
    const rights = await readFreshRecordPermissions(tx, { tenantId, tenantKey: tenant.key, userId });
    if (!rights || !MEMBERSHIP_CATEGORY_MANAGE_PERMISSIONS.every(key => rights.tenant.includes(key))) return null;
    const day = membershipDayForTenant(now, tenant.timezone);
    const unresolved = [
      ...(filter !== "archived" ? [{ categoryId: null }] : []),
      ...(filter !== "unclassified" ? [{ category: { is: { tenantId, archivedAt: { not: null } } } }] : []),
    ];
    const rows = await tx.personMembership.findMany({
      where: {
        tenantId, person: { tenantId, isActive: true },
        ...activeMembershipOnDay(day),
        AND: [{ OR: unresolved }, ...(after ? [{ id: { gt: after } }] : [])],
      },
      orderBy: { id: "asc" },
      take: REVIEW_PAGE_SIZE + 1,
      select: {
        id: true, personId: true, membershipType: true, startsAt: true, endsAt: true, updatedAt: true,
        person: { select: { firstName: true, lastName: true } },
        category: { select: { id: true, name: true } },
      },
    });
    const page = rows.slice(0, REVIEW_PAGE_SIZE);
    return {
      day,
      records: page.map(row => ({
        id: row.id, personId: row.personId,
        personName: [row.person.firstName, row.person.lastName].filter(Boolean).join(" "),
        legacyType: row.membershipType, category: row.category,
        startsAt: row.startsAt.toISOString().slice(0, 10), endsAt: row.endsAt?.toISOString().slice(0, 10) ?? null,
        updatedAt: row.updatedAt.toISOString(),
      })),
      next: rows.length > REVIEW_PAGE_SIZE ? page[page.length - 1].id : null,
    };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
}
