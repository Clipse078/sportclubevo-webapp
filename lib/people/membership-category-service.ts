import { Prisma } from "@prisma/client";
import { isMembershipAdapterWriteConflict } from "@/lib/people/membership-category-write-conflict";
import { prisma } from "@/lib/db/prisma";
import { readFreshRecordPermissions } from "@/lib/permissions/services/effective-permission-resolver";
import { MEMBERSHIP_CATEGORY_MANAGE_PERMISSIONS } from "./membership-category-access";
import { writeAuditRecord } from "@/lib/audit/audit-record";
import { parseMembershipStarterTypes, type LegacyMembershipClass, type MembershipCategoryInput } from "./membership-category-policy";

const categorySelect = {
  id: true, name: true, colorHex: true, legacyType: true, archivedAt: true,
  updatedAt: true,
} as const;
export type MembershipCategoryRecord = Prisma.MembershipCategoryGetPayload<{ select: typeof categorySelect }>;
export { MEMBERSHIP_CATEGORY_MANAGE_PERMISSIONS } from "./membership-category-access";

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

type Actor = { id?: string; activeTenantId?: string | null; effectiveUserId?: string | null; actorUserId?: string | null; isImpersonating?: boolean };

function ownTenantActor(tenantId: string, actor: Actor): string | null {
  return actor.id && actor.activeTenantId === tenantId && !actor.isImpersonating &&
    (!actor.effectiveUserId || actor.effectiveUserId === actor.id) &&
    (!actor.actorUserId || actor.actorUserId === actor.id) ? actor.id : null;
}
type Mutation = { type: "create"; values: MembershipCategoryInput; legacyType: LegacyMembershipClass }
  | { type: "edit"; id: string; version: string; values: MembershipCategoryInput }
  | { type: "archive" | "restore"; id: string; version: string };
type Result = { ok: true; category: MembershipCategoryRecord }
  | { ok: false; status: 403 | 404 | 409; error: string };

export async function mutateMembershipCategory(tenantId: string, actor: Actor, mutation: Mutation): Promise<Result> {
  const effectiveUserId = ownTenantActor(tenantId, actor);
  if (!effectiveUserId) return { ok: false, status: 403, error: "Die Verwaltung erfordert eine eigene Vereinssitzung." };
  try {
    return await prisma.$transaction(async tx => {
      const tenant = await tx.tenant.findFirst({ where: { id: tenantId, status: "ACTIVE" }, select: { id: true, key: true } });
      if (!tenant) return { ok: false, status: 403, error: "Kein Zugriff." };
      const rights = await readFreshRecordPermissions(tx, { tenantId, tenantKey: tenant.key, userId: effectiveUserId });
      // Configuring tenant taxonomy is an administration action, not an
      // implicit right granted by a roster, platform role, or organisation view.
      if (!rights || !MEMBERSHIP_CATEGORY_MANAGE_PERMISSIONS.every(permission => rights.tenant.includes(permission))) {
        return { ok: false, status: 403, error: "Keine Berechtigung zur Verwaltung von Mitgliedschaftstypen." };
      }

      const before = mutation.type === "create" ? null : await tx.membershipCategory.findFirst({
        where: { tenantId, id: mutation.id }, select: categorySelect,
      });
      if (mutation.type !== "create" && !before) return { ok: false, status: 404, error: "Mitgliedschaftstyp nicht gefunden." };
      if (mutation.type !== "create" && before!.updatedAt.toISOString() !== mutation.version) {
        return { ok: false, status: 409, error: "Der Typ wurde geändert. Bitte neu laden." };
      }
      if (mutation.type === "archive" && before!.archivedAt || mutation.type === "restore" && !before!.archivedAt) {
        return { ok: false, status: 409, error: "Der Typ hat bereits diesen Status. Bitte neu laden." };
      }
      const category = mutation.type === "create"
        ? await tx.membershipCategory.create({ data: { tenantId, ...mutation.values, legacyType: mutation.legacyType }, select: categorySelect })
        : await tx.membershipCategory.update({
          where: { tenantId_id: { tenantId, id: mutation.id } },
          data: mutation.type === "edit" ? mutation.values : { archivedAt: mutation.type === "archive" ? new Date() : null },
          select: categorySelect,
        });
      await writeAuditRecord(tx, {
        tenantId, actorUserId: effectiveUserId, effectiveUserId,
        moduleKey: "persons", entityType: "MembershipCategory", entityId: category.id,
        action: "MEMBERSHIP_CATEGORY_" + mutation.type.toUpperCase(),
        beforeJson: before, afterJson: category,
      });
      return { ok: true, category };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  } catch (error) {
    if (isMembershipAdapterWriteConflict(error) || (error instanceof Prisma.PrismaClientKnownRequestError && ["P2002", "P2034"].includes(error.code))) {
      return { ok: false, status: 409, error: "Name bereits vergeben oder gleichzeitig geändert. Bitte neu laden." };
    }
    throw error;
  }
}

/**
 * Explicit, one-time configuration for an empty tenant catalogue. No automatic
 * setup, membership assignment, tariff, access policy or fee creation.
 * Serializable empty-catalogue check and inserts protect concurrent setup;
 * archived categories also disqualify the initializer.
 */
export async function initializeMembershipCategories(tenantId: string, actor: Actor, raw: unknown): Promise<
  { ok: true; categories: MembershipCategoryRecord[] } | { ok: false; status: 400 | 403 | 409; error: string }
> {
  const rows = parseMembershipStarterTypes(raw);
  if (!rows) return { ok: false, status: 400, error: "Bezeichnungen, Grundtypen und Farben prüfen." };
  const userId = ownTenantActor(tenantId, actor);
  if (!userId) {
    return { ok: false, status: 403, error: "Die Einrichtung erfordert eine eigene Vereinssitzung." };
  }
  try {
    return await prisma.$transaction(async tx => {
      const tenant = await tx.tenant.findFirst({ where: { id: tenantId, status: "ACTIVE" }, select: { id: true, key: true } });
      const rights = tenant && await readFreshRecordPermissions(tx, { tenantId, tenantKey: tenant.key, userId });
      if (!rights || !MEMBERSHIP_CATEGORY_MANAGE_PERMISSIONS.every(permission => rights.tenant.includes(permission))) {
        return { ok: false, status: 403, error: "Keine Berechtigung zur Einrichtung von Mitgliedschaftstypen." };
      }
      const existing = await tx.membershipCategory.findFirst({ where: { tenantId }, select: { id: true } });
      if (existing) return { ok: false, status: 409, error: "Es gibt bereits eigene Typen. Bitte neu laden und einzeln ergänzen." };
      const categories: MembershipCategoryRecord[] = [];
      for (const row of rows) {
        const category = await tx.membershipCategory.create({ data: { tenantId, ...row }, select: categorySelect });
        await writeAuditRecord(tx, {
          tenantId, actorUserId: userId, effectiveUserId: userId,
          moduleKey: "persons", entityType: "MembershipCategory", entityId: category.id,
          action: "MEMBERSHIP_CATEGORY_CREATE", afterJson: category, metadataJson: { source: "catalogue-initialization" },
        });
        categories.push(category);
      }
      return { ok: true, categories };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  } catch (error) {
    if (isMembershipAdapterWriteConflict(error) || (error instanceof Prisma.PrismaClientKnownRequestError && ["P2002", "P2034"].includes(error.code))) {
      return { ok: false, status: 409, error: "Die Einrichtung wurde gleichzeitig geändert. Bitte neu laden." };
    }
    throw error;
  }
}
