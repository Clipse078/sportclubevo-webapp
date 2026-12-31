/**
 * PERSON-UX-04: Canonical PersonMembership domain service.
 *
 * Centralises all business validation and cross-tenant enforcement for club
 * membership operations. No Prisma calls are spread through routes.
 *
 * ARCHITECTURAL INVARIANTS (enforced here, not in routes):
 *   - Target Person MUST belong to the caller's tenant.
 *   - Membership MUST belong to the same tenant.
 *   - Membership MUST belong to the target Person.
 *   - endsAt MUST NOT be earlier than startsAt.
 *   - Ending a membership NEVER deletes the record.
 *   - Ending a membership does NOT touch Person.isActive, UserRole,
 *     TenantMembership, PersonAssignment, or any sporting relation.
 *   - Club membership is INDEPENDENT of every other relation.
 */

import { prisma } from "@/lib/db/prisma";
import { Prisma, PersonMembershipStatus, PersonMembershipType } from "@prisma/client";
import { readFreshRecordPermissions } from "@/lib/permissions/services/effective-permission-resolver";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { writeAuditRecord } from "@/lib/audit/audit-record";
import { MEMBERSHIP_CATEGORY_MANAGE_PERMISSIONS } from "@/lib/people/membership-category-access";
import { membershipDateKey, membershipDayForTenant, membershipPeriodOnDay, validateDates } from "@/lib/people/membership-validation";

export { validateDates };
export type { MembershipValidationResult } from "@/lib/people/membership-validation";

// ── Validation helpers ────────────────────────────────────────────────────────

export const VALID_MEMBERSHIP_STATUSES = Object.values(PersonMembershipStatus) as string[];
export const VALID_MEMBERSHIP_TYPES = Object.values(PersonMembershipType) as string[];

export function isMembershipStatus(value: string): value is PersonMembershipStatus {
  return VALID_MEMBERSHIP_STATUSES.includes(value);
}

export function isMembershipType(value: string): value is PersonMembershipType {
  return VALID_MEMBERSHIP_TYPES.includes(value);
}

// ── Tenant-scoped resolution ──────────────────────────────────────────────────

/**
 * Resolves a Person and enforces strict tenant isolation.
 * Returns null when the person doesn't exist or belongs to a different tenant.
 */
export async function resolveTenantPerson(personId: string, tenantId: string) {
  const person = await prisma.person.findUnique({
    where: { id: personId },
    select: { id: true, tenantId: true },
  });
  if (!person || person.tenantId !== tenantId) return null;
  return person;
}

/**
 * Resolves a PersonMembership and enforces strict tenant + person isolation.
 * Returns null when any constraint fails.
 */
export async function resolveTenantPersonMembership(
  membershipId: string,
  personId: string,
  tenantId: string,
) {
  const membership = await prisma.personMembership.findFirst({
    where: { id: membershipId, personId, tenantId },
    select: {
      id: true,
      tenantId: true,
      personId: true,
      membershipType: true,
      categoryId: true,
      status: true,
      memberNumber: true,
      startsAt: true,
      endsAt: true,
      notes: true,
    },
  });
  return membership ?? null;
}

// ── Service operations ────────────────────────────────────────────────────────

export type CreateMembershipInput = {
  tenantId: string;
  personId: string;
  membershipType?: PersonMembershipType;
  memberNumber?: string | null;
  startsAt: Date;
  endsAt?: Date | null;
  notes?: string | null;
};

export type UpdateMembershipInput = {
  membershipType?: PersonMembershipType;
  status?: PersonMembershipStatus;
  memberNumber?: string | null;
  startsAt?: Date;
  endsAt?: Date | null;
  notes?: string | null;
};

const MEMBERSHIP_SELECT = {
  id: true,
  tenantId: true,
  personId: true,
  membershipType: true,
  category: { select: { id: true, name: true, colorHex: true, legacyType: true, archivedAt: true } },
  status: true,
  memberNumber: true,
  startsAt: true,
  endsAt: true,
  notes: true,
  createdAt: true,
  updatedAt: true,
} as const;

/**
 * Creates a new PersonMembership record.
 * Caller is responsible for tenant/person resolution before calling.
 */
export async function createPersonMembership(input: CreateMembershipInput) {
  return prisma.personMembership.create({
    data: {
      tenantId: input.tenantId,
      personId: input.personId,
      membershipType: input.membershipType ?? PersonMembershipType.ACTIVE_MEMBER,
      status: PersonMembershipStatus.ACTIVE,
      memberNumber: input.memberNumber ?? null,
      startsAt: input.startsAt,
      endsAt: input.endsAt ?? null,
      notes: input.notes ?? null,
    },
    select: MEMBERSHIP_SELECT,
  });
}

/**
 * Updates an existing PersonMembership record.
 * Caller must have resolved the membership first (resolveTenantPersonMembership).
 */
export async function updatePersonMembership(
  membershipId: string,
  input: UpdateMembershipInput,
  scope: {tenantId: string; personId: string},
) {
  return prisma.personMembership.update({
    where: { id: membershipId, ...scope, categoryId: null },
    data: {
      ...(input.membershipType !== undefined ? { membershipType: input.membershipType } : {}),
      ...(input.status !== undefined ? { status: input.status } : {}),
      ...(input.memberNumber !== undefined ? { memberNumber: input.memberNumber } : {}),
      ...(input.startsAt !== undefined ? { startsAt: input.startsAt } : {}),
      ...(input.endsAt !== undefined ? { endsAt: input.endsAt } : {}),
      ...(input.notes !== undefined ? { notes: input.notes } : {}),
    },
    select: MEMBERSHIP_SELECT,
  });
}

/**
 * Ends a PersonMembership by setting status to ENDED and recording the end date.
 * NEVER deletes the record — historical membership periods are preserved permanently.
 * Does NOT touch Person.isActive or any other relation.
 */
export async function endPersonMembership(
  membershipId: string,
  endsAt: Date,
  scope: {tenantId: string; personId: string},
) {
  return prisma.personMembership.update({
    where: { id: membershipId, ...scope, categoryId: null },
    data: {
      status: PersonMembershipStatus.ENDED,
      endsAt,
    },
    select: MEMBERSHIP_SELECT,
  });
}

// ── Explicit tenant-owned category assignment ──────────────────────────────
// Legacy membership writes remain compatible. Categorised writes recheck
// authority and membership scope inside the same serializable transaction.
type MembershipActor = { id?: string; effectiveUserId?: string | null; actorUserId?: string | null; isImpersonating?: boolean };

export class MembershipCategoryAssignmentError extends Error {
  constructor(readonly status: 400 | 403 | 404 | 409, message: string) { super(message); }
}

async function categoryWriteAuthority(tx: Prisma.TransactionClient, tenantId: string, actor: MembershipActor, review = false) {
  const userId = actor.effectiveUserId ?? actor.id;
  const tenant = await tx.tenant.findFirst({ where: { id: tenantId, status: "ACTIVE" }, select: { key: true, timezone: true } });
  const rights = tenant && userId && !actor.isImpersonating
    ? await readFreshRecordPermissions(tx, { tenantId, tenantKey: tenant.key, userId }) : null;
  if (!userId || !rights?.tenant.includes(PERMISSIONS.PEOPLE_MANAGE) ||
      (review && (!actor.id || actor.id !== userId || (actor.actorUserId && actor.actorUserId !== userId) ||
        !MEMBERSHIP_CATEGORY_MANAGE_PERMISSIONS.every(key => rights.tenant.includes(key))))) {
    throw new MembershipCategoryAssignmentError(403, "Kein Zugriff.");
  }
  return { identity: { tenantId, actorUserId: actor.id ?? userId, effectiveUserId: userId }, timezone: tenant?.timezone };
}

async function activeCategory(tx: Prisma.TransactionClient, tenantId: string, id: string) {
  const category = await tx.membershipCategory.findFirst({ where: { tenantId, id, archivedAt: null }, select: { id: true, legacyType: true } });
  if (!category) throw new MembershipCategoryAssignmentError(404, "Aktiver Mitgliedschaftstyp nicht gefunden.");
  return category;
}

/** An exit date is the last day of membership. Open periods have no upper bound. */
async function requireAvailableCategoryPeriod(
  tx: Prisma.TransactionClient,
  input: { tenantId: string; personId: string; categoryId: string; startsAt: Date; endsAt: Date | null },
  excludeMembershipId?: string,
) {
  const firstDay = new Date(membershipDateKey(input.startsAt));
  const dayAfterExit = input.endsAt ? new Date(membershipDateKey(input.endsAt)) : null;
  if (dayAfterExit) dayAfterExit.setUTCDate(dayAfterExit.getUTCDate() + 1);

  const conflict = await tx.personMembership.findFirst({
    where: {
      tenantId: input.tenantId,
      personId: input.personId,
      categoryId: input.categoryId,
      ...(excludeMembershipId ? { id: { not: excludeMembershipId } } : {}),
      ...(dayAfterExit ? { startsAt: { lt: dayAfterExit } } : {}),
      OR: [{ endsAt: null }, { endsAt: { gte: firstDay } }],
    },
    select: { id: true },
  });
  if (conflict) {
    throw new MembershipCategoryAssignmentError(
      409,
      "Für diesen Mitgliedschaftstyp besteht bereits eine Mitgliedschaft im gewählten Zeitraum.",
    );
  }
}

export async function createCategorizedMembership(input: CreateMembershipInput & { categoryId: string }, actor: MembershipActor) {
  return prisma.$transaction(async tx => {
    const { identity } = await categoryWriteAuthority(tx, input.tenantId, actor);
    const person = await tx.person.findFirst({ where: { id: input.personId, tenantId: input.tenantId }, select: { id: true } });
    if (!person) throw new MembershipCategoryAssignmentError(404, "Person nicht gefunden.");
    const category = await activeCategory(tx, input.tenantId, input.categoryId);
    const endsAt = input.endsAt ?? null;
    const dates = validateDates(input.startsAt, endsAt);
    if (!dates.ok) throw new MembershipCategoryAssignmentError(400, dates.message);
    await requireAvailableCategoryPeriod(tx, {
      tenantId: input.tenantId, personId: input.personId, categoryId: category.id,
      startsAt: input.startsAt, endsAt,
    });
    const membership = await tx.personMembership.create({
      data: { tenantId: input.tenantId, personId: input.personId, categoryId: category.id, membershipType: category.legacyType,
        status: PersonMembershipStatus.ACTIVE, memberNumber: input.memberNumber ?? null, startsAt: input.startsAt, endsAt, notes: input.notes ?? null },
      select: MEMBERSHIP_SELECT,
    });
    await writeAuditRecord(tx, { ...identity, moduleKey: "persons", entityType: "PersonMembership", entityId: membership.id,
      action: "membership_created", afterJson: { categoryId: category.id, membershipType: category.legacyType, authSideEffect: "none" } });
    return membership;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}

export async function updateCategorizedMembership(tenantId: string, personId: string, membershipId: string, categoryId: string | undefined, input: UpdateMembershipInput, actor: MembershipActor, review?: { expectedUpdatedAt: string; now?: Date }) {
  return prisma.$transaction(async tx => {
    const { identity, timezone } = await categoryWriteAuthority(tx, tenantId, actor, !!review);
    const existing = await tx.personMembership.findFirst({ where: { id: membershipId, tenantId, personId, person: { tenantId, ...(review ? { isActive: true } : {}) } },
      select: { id: true, categoryId: true, membershipType: true, status: true, startsAt: true, endsAt: true, updatedAt: true } });
    if (!existing) throw new MembershipCategoryAssignmentError(404, "Mitgliedschaft nicht gefunden.");
    if (review && (!categoryId || Object.keys(input).length !== 0 || existing.categoryId !== null ||
        existing.status !== PersonMembershipStatus.ACTIVE ||
        membershipPeriodOnDay(existing, membershipDayForTenant(review.now ?? new Date(), timezone)) !== "current" ||
        existing.updatedAt.toISOString() !== review.expectedUpdatedAt)) {
      throw new MembershipCategoryAssignmentError(409, "Die Zuordnung hat sich geändert oder ist nicht mehr offen. Bitte erneut prüfen.");
    }
    if (existing.status === PersonMembershipStatus.ENDED) throw new MembershipCategoryAssignmentError(409, "Beendete Mitgliedschaften bleiben unverändert.");
    if (existing.categoryId && categoryId && existing.categoryId !== categoryId) {
      throw new MembershipCategoryAssignmentError(409, "Typwechsel: bisherige Mitgliedschaft beenden und neue Mitgliedschaft erfassen.");
    }
    let assignedCategory = existing.categoryId;
    if (categoryId && !existing.categoryId) {
      const category = await activeCategory(tx, tenantId, categoryId);
      if (category.legacyType !== existing.membershipType) throw new MembershipCategoryAssignmentError(409, "Der Grundtyp muss übereinstimmen. Bei einem Typwechsel eine neue Mitgliedschaft erfassen.");
      assignedCategory = category.id;
    }
    if (!assignedCategory) throw new MembershipCategoryAssignmentError(400, "Mitgliedschaftstyp fehlt.");
    if (input.membershipType !== undefined && input.membershipType !== existing.membershipType) {
      throw new MembershipCategoryAssignmentError(409, "Der Grundtyp einer zugeordneten Mitgliedschaft bleibt unverändert.");
    }
    const startsAt = input.startsAt ?? existing.startsAt;
    const endsAt = input.endsAt === undefined ? existing.endsAt : input.endsAt;
    const validated = validateDates(startsAt, endsAt);
    if (!validated.ok) throw new MembershipCategoryAssignmentError(400, validated.message);
    if (input.status === PersonMembershipStatus.ENDED && endsAt === null) {
      throw new MembershipCategoryAssignmentError(400, "Zum Beenden der Mitgliedschaft ist ein Austrittsdatum erforderlich.");
    }

    const expandsPeriod = membershipDateKey(startsAt) < membershipDateKey(existing.startsAt) ||
      (existing.endsAt !== null && (endsAt === null || membershipDateKey(endsAt) > membershipDateKey(existing.endsAt)));
    const reactivates = input.status === PersonMembershipStatus.ACTIVE && existing.status !== PersonMembershipStatus.ACTIVE;
    if (!existing.categoryId || expandsPeriod || reactivates) {
      await requireAvailableCategoryPeriod(tx, { tenantId, personId, categoryId: assignedCategory, startsAt, endsAt }, membershipId);
    }
    const membership = await tx.personMembership.update({
      where: { id: membershipId, tenantId, personId, ...(review ? { categoryId: null, updatedAt: existing.updatedAt } : {}) },
      data: { categoryId: assignedCategory, ...(input.status !== undefined ? {status:input.status} : {}),
        ...(input.memberNumber !== undefined ? {memberNumber:input.memberNumber} : {}),
        ...(input.startsAt !== undefined ? {startsAt:input.startsAt} : {}),
        ...(input.endsAt !== undefined ? {endsAt:input.endsAt} : {}),
        ...(input.notes !== undefined ? {notes:input.notes} : {}) },
      select: MEMBERSHIP_SELECT,
    });
    await writeAuditRecord(tx, { ...identity, moduleKey: "persons", entityType: "PersonMembership", entityId: membership.id,
      action: input.status === PersonMembershipStatus.ENDED ? "membership_ended" : "membership_updated", beforeJson: {categoryId: existing.categoryId, membershipType: existing.membershipType, status: existing.status},
      afterJson: {categoryId: assignedCategory, membershipType: membership.membershipType, status: membership.status, authSideEffect: "none", ...(review ? { source: "legacy_reconciliation" } : {})} });
    return membership;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}
