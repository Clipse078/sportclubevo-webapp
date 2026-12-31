/**
 * lib/registrations/waiting-list-service.ts
 *
 * REG-WAIT-01: Transactional service layer for the canonical Waiting List domain.
 *
 * Invariants enforced here:
 *   - Tenant isolation: Registration, Person, OrgUnit, TeamSeason, responsibleUser
 *     all validated against the same tenantId.
 *   - No duplicate active entries: at most one non-terminal WaitingListEntry
 *     per Registration at any time.
 *   - Scope consistency: exactly the FK matching scopeType is set.
 *   - Atomic transitions: Registration.status and WaitingListEntry mutations
 *     run in a single transaction where possible.
 *   - Placement safety: PlayerSquadMember uniqueness is enforced; non-player
 *     registrations do NOT create squad records.
 */

import { WaitingListStatus, WaitingListPriority, WaitingListScopeType } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { requireTenant } from "@/lib/tenants/require-tenant";
import { logAction } from "@/lib/audit/log-action";
import { getWaitingListEntryForTenant } from "./waiting-list-queries";

// ── Constants ────────────────────────────────────────────────────────────────

const TERMINAL_STATUSES: WaitingListStatus[] = ["PLACED", "WITHDRAWN", "REJECTED", "ARCHIVED"];


// ── Input types ──────────────────────────────────────────────────────────────

export type CreateWaitingListEntryInput = {
  registrationId: string;
  scopeType: WaitingListScopeType;
  targetGroupId?: string | null;
  orgUnitId?: string | null;
  teamSeasonId?: string | null;
  priority?: WaitingListPriority;
  responsibleUserId?: string | null;
  reason?: string | null;
  internalNote?: string | null;
};

export type UpdateWaitingListEntryInput = {
  priority?: WaitingListPriority;
  responsibleUserId?: string | null;
  reason?: string | null;
  internalNote?: string | null;
  status?: WaitingListStatus;
};


// ── Scope validation ─────────────────────────────────────────────────────────

async function validateScope(
  tenantId: string,
  scopeType: WaitingListScopeType,
  targetGroupId: string | null | undefined,
  orgUnitId: string | null | undefined,
  teamSeasonId: string | null | undefined,
) {
  if (scopeType === "TARGET_GROUP") {
    if (!targetGroupId) throw new Error("targetGroupId ist erforderlich für Scope TARGET_GROUP.");
    const tg = await prisma.targetGroup.findFirst({
      where: { id: targetGroupId, OR: [{ tenantId }, { tenantId: null }] },
      select: { id: true },
    });
    if (!tg) throw new Error("Zielgruppe nicht gefunden oder gehört zu einem anderen Mandanten.");
  } else if (scopeType === "ORG_UNIT") {
    if (!orgUnitId) throw new Error("orgUnitId ist erforderlich für Scope ORG_UNIT.");
    const ou = await prisma.orgUnit.findFirst({
      where: { id: orgUnitId, OR: [{ tenantId }, { tenantId: null }] },
      select: { id: true },
    });
    if (!ou) throw new Error("Organisationseinheit nicht gefunden oder gehört zu einem anderen Mandanten.");
  } else if (scopeType === "TEAM_SEASON") {
    if (!teamSeasonId) throw new Error("teamSeasonId ist erforderlich für Scope TEAM_SEASON.");
    const ts = await prisma.teamSeason.findFirst({
      where: { id: teamSeasonId, team: { tenantId } },
      select: { id: true },
    });
    if (!ts) throw new Error("TeamSeason nicht gefunden oder gehört zu einem anderen Mandanten.");
  }
}

// ── CREATE ────────────────────────────────────────────────────────────────────

export async function createWaitingListEntry(
  tenantSlug: string,
  input: CreateWaitingListEntryInput,
  actorUserId: string | null = null,
) {
  const tenant = await requireTenant(tenantSlug);
  const tenantId = tenant.id;

  // Validate Registration belongs to this tenant.
  const registration = await prisma.registration.findFirst({
    where: { id: input.registrationId, tenantId },
    select: { id: true, status: true, personId: true, type: true },
  });
  if (!registration) {
    throw new Error("Anmeldung nicht gefunden oder gehört zu einem anderen Mandanten.");
  }

  // Check no active entry already exists.
  const existing = await prisma.waitingListEntry.findFirst({
    where: {
      tenantId,
      registrationId: input.registrationId,
      status: { notIn: TERMINAL_STATUSES },
    },
    select: { id: true, status: true },
  });
  if (existing) {
    throw new Error("Diese Anmeldung hat bereits einen aktiven Wartelisten-Eintrag.");
  }

  // Validate scope FK.
  await validateScope(tenantId, input.scopeType, input.targetGroupId, input.orgUnitId, input.teamSeasonId);

  // Validate responsible user belongs to this tenant.
  if (input.responsibleUserId) {
    const u = await prisma.user.findFirst({
      where: { id: input.responsibleUserId, tenantId },
      select: { id: true },
    });
    if (!u) throw new Error("Verantwortliche Person nicht gefunden oder gehört zu einem anderen Mandanten.");
  }

  // Transactional: create WaitingListEntry + update Registration status.
  const [entry] = await prisma.$transaction([
    prisma.waitingListEntry.create({
      data: {
        tenantId,
        registrationId: input.registrationId,
        personId: registration.personId ?? undefined,
        scopeType: input.scopeType,
        targetGroupId: input.scopeType === "TARGET_GROUP" ? (input.targetGroupId ?? null) : null,
        orgUnitId: input.scopeType === "ORG_UNIT" ? (input.orgUnitId ?? null) : null,
        teamSeasonId: input.scopeType === "TEAM_SEASON" ? (input.teamSeasonId ?? null) : null,
        status: "WAITING",
        priority: input.priority ?? "NORMAL",
        responsibleUserId: input.responsibleUserId ?? null,
        reason: input.reason ?? null,
        internalNote: input.internalNote ?? null,
        addedAt: new Date(),
        addedByUserId: actorUserId,
      },
      select: { id: true },
    }),
    prisma.registration.update({
      where: { id: input.registrationId },
      data: { status: "WAITING" },
      select: { id: true, status: true },
    }),
  ]);

  // Audit log for both entities.
  await Promise.all([
    logAction({
      actorUserId,
      moduleKey: "registrations",
      entityType: "WaitingListEntry",
      entityId: entry.id,
      action: "WAITING_LIST_CREATED",
      afterJson: {
        registrationId: input.registrationId,
        scopeType: input.scopeType,
        targetGroupId: input.targetGroupId ?? null,
        orgUnitId: input.orgUnitId ?? null,
        teamSeasonId: input.teamSeasonId ?? null,
        priority: input.priority ?? "NORMAL",
        responsibleUserId: input.responsibleUserId ?? null,
      },
    }),
    logAction({
      actorUserId,
      moduleKey: "registrations",
      entityType: "Registration",
      entityId: input.registrationId,
      action: "STATUS_CHANGE",
      beforeJson: { status: registration.status },
      afterJson: { status: "WAITING", waitingListEntryId: entry.id },
    }),
  ]);

  return getWaitingListEntryForTenant(tenantSlug, entry.id);
}

// ── UPDATE ────────────────────────────────────────────────────────────────────

export async function updateWaitingListEntry(
  tenantSlug: string,
  entryId: string,
  input: UpdateWaitingListEntryInput,
  actorUserId: string | null = null,
) {
  const tenant = await requireTenant(tenantSlug);
  const tenantId = tenant.id;

  const existing = await prisma.waitingListEntry.findFirst({
    where: { id: entryId, tenantId },
    select: { id: true, status: true, priority: true, responsibleUserId: true },
  });
  if (!existing) throw new Error("Wartelisten-Eintrag nicht gefunden.");

  if (TERMINAL_STATUSES.includes(existing.status)) {
    throw new Error("Abgeschlossene Wartelisten-Einträge können nicht mehr bearbeitet werden.");
  }

  if (input.status === "PLACED") throw new Error("Bitte die geprüfte Aufnahme verwenden.");
  // Validate responsible user.
  if (input.responsibleUserId !== undefined && input.responsibleUserId !== null) {
    const u = await prisma.user.findFirst({
      where: { id: input.responsibleUserId, tenantId },
      select: { id: true },
    });
    if (!u) throw new Error("Verantwortliche Person nicht gefunden oder gehört zu einem anderen Mandanten.");
  }

  // Compute lifecycle timestamps.
  const now = new Date();
  const statusData: Record<string, unknown> = {};
  if (input.status === "CONTACTED") statusData.lastContactedAt = now;
  if (input.status === "OFFERED") statusData.offeredAt = now;
  if (input.status && TERMINAL_STATUSES.includes(input.status)) {
    statusData.resolvedAt = now;
    statusData.resolvedByUserId = actorUserId;
  }

  const updated = await prisma.waitingListEntry.update({
    where: { id: entryId, tenantId, status: existing.status },
    data: {
      ...(input.priority !== undefined && { priority: input.priority }),
      ...(input.responsibleUserId !== undefined && { responsibleUserId: input.responsibleUserId }),
      ...(input.reason !== undefined && { reason: input.reason }),
      ...(input.internalNote !== undefined && { internalNote: input.internalNote }),
      ...(input.status !== undefined && { status: input.status }),
      ...statusData,
    },
    select: { id: true },
  });

  await logAction({
    actorUserId,
    moduleKey: "registrations",
    entityType: "WaitingListEntry",
    entityId: entryId,
    action: input.status ? "WAITING_LIST_STATUS_CHANGE" : "WAITING_LIST_UPDATED",
    beforeJson: { status: existing.status, priority: existing.priority },
    afterJson: {
      status: input.status ?? existing.status,
      priority: input.priority ?? existing.priority,
      responsibleUserId: input.responsibleUserId,
    },
  });

  return getWaitingListEntryForTenant(tenantSlug, updated.id);
}

// ── HARD DELETE ───────────────────────────────────────────────────────────────

export async function deleteWaitingListEntryPermanently(
  tenantId: string,
  entryId: string,
): Promise<{ label: string } | null> {
  const entry = await prisma.waitingListEntry.findFirst({
    where: { id: entryId, tenantId },
    select: {
      id: true,
      registrationId: true,
      registration: { select: { firstName: true, lastName: true } },
    },
  });
  if (!entry) return null;

  const label = `${entry.registration.firstName} ${entry.registration.lastName}`;

  await prisma.waitingListEntry.delete({ where: { id: entryId } });

  return { label };
}

export async function getWaitingListDeletionImpact(
  tenantId: string,
  entryId: string,
): Promise<{ registrationLabel: string; status: string } | null> {
  const entry = await prisma.waitingListEntry.findFirst({
    where: { id: entryId, tenantId },
    select: {
      status: true,
      registration: { select: { firstName: true, lastName: true } },
    },
  });
  if (!entry) return null;
  return {
    registrationLabel: `${entry.registration.firstName} ${entry.registration.lastName}`,
    status: entry.status,
  };
}
