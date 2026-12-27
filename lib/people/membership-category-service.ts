import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { readFreshRecordPermissions } from "@/lib/permissions/services/effective-permission-resolver";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { writeAuditRecord } from "@/lib/audit/audit-record";
import type { LegacyMembershipClass, MembershipCategoryInput } from "./membership-category-policy";

const categorySelect = {
  id: true, name: true, colorHex: true, legacyType: true, archivedAt: true,
  updatedAt: true,
} as const;
export type MembershipCategoryRecord = Prisma.MembershipCategoryGetPayload<{ select: typeof categorySelect }>;
export const MEMBERSHIP_CATEGORY_MANAGE_PERMISSIONS = [
  PERMISSIONS.USERS_MANAGE_MEMBERSHIPS, PERMISSIONS.ORG_MANAGE, PERMISSIONS.PEOPLE_MANAGE,
] as const;

export async function listMembershipCategories(tenantId: string) {
  return prisma.membershipCategory.findMany({
    where: { tenantId }, select: categorySelect,
    orderBy: [{ archivedAt: { sort: "asc", nulls: "first" } }, { name: "asc" }, { id: "asc" }],
  });
}

type Actor = { id?: string; effectiveUserId?: string | null; actorUserId?: string | null; isImpersonating?: boolean };
type Mutation = { type: "create"; values: MembershipCategoryInput; legacyType: LegacyMembershipClass }
  | { type: "edit"; id: string; version: string; values: MembershipCategoryInput }
  | { type: "archive" | "restore"; id: string; version: string };
type Result = { ok: true; category: MembershipCategoryRecord }
  | { ok: false; status: 403 | 404 | 409; error: string };

export async function mutateMembershipCategory(tenantId: string, actor: Actor, mutation: Mutation): Promise<Result> {
  try {
    return await prisma.$transaction(async tx => {
      const tenant = await tx.tenant.findFirst({ where: { id: tenantId, status: "ACTIVE" }, select: { id: true, key: true } });
      const effectiveUserId = actor.effectiveUserId ?? actor.id;
      if (!tenant || !effectiveUserId || actor.isImpersonating) return { ok: false, status: 403, error: "Kein Zugriff." };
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
        tenantId, actorUserId: actor.id ?? effectiveUserId, effectiveUserId,
        moduleKey: "persons", entityType: "MembershipCategory", entityId: category.id,
        action: "MEMBERSHIP_CATEGORY_" + mutation.type.toUpperCase(),
        beforeJson: before, afterJson: category,
      });
      return { ok: true, category };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && ["P2002", "P2034"].includes(error.code)) {
      return { ok: false, status: 409, error: "Name bereits vergeben oder gleichzeitig geändert. Bitte neu laden." };
    }
    throw error;
  }
}
