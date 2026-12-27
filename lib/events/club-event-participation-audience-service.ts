import { Prisma, type EventParticipationAudienceKind } from "@prisma/client";
import { notifyPersonalDashboardForClubEventAudience } from "@/lib/dashboard/read-model/invalidate-audience";
import { prisma } from "@/lib/db/prisma";
import {
  resolveOrgUnitAudiencePersonIds,
  resolveRoleAudiencePersonIds,
  resolveTeamAudiencePersonIds,
} from "@/lib/requirements/requirement-audience-resolvers";
import { ClubEventNotFoundError } from "./club-events-service";
import { activeRootedOrgUnitWhere } from "@/lib/org/active-unit-tree";
import {
  clubEventAudienceEntryWhere,
  clubEventAudienceEventWhere,
  clubEventAudiencePersonWhere,
  clubEventAudienceRoleWhere,
  clubEventAudienceTeamWhere,
  clubEventAudienceReferenceSelect,
  type ClubEventAudienceReference,
} from "./club-event-participation-audience-policy";
import { writeAuditRecord } from "@/lib/audit/audit-record";
import { assertClubEventAudienceManage } from "./club-event-participation-audience-access";

export type ClubEventAudienceEntryDto = {
  id: string;
  kind: EventParticipationAudienceKind;
  label: string;
  referenceId: string;
};

function formatPersonName(input: {
  firstName: string;
  lastName: string;
  displayName: string | null;
}): string {
  return input.displayName?.trim() || `${input.firstName} ${input.lastName}`.trim();
}

export async function listClubEventAudienceEntries(
  tenantId: string,
  eventId: string,
): Promise<ClubEventAudienceEntryDto[]> {
  const [rows, metadata] = await Promise.all([
    prisma.eventParticipationAudienceEntry.findMany({
      where: clubEventAudienceEntryWhere(tenantId, [eventId], true),
      select: {
        id: true,
        kind: true,
        person: { select: { id: true, firstName: true, lastName: true, displayName: true } },
        team: { select: { id: true, name: true } },
        orgUnit: { select: { id: true, name: true } },
        role: { select: { id: true, name: true } },
      },
    }),
    prisma.eventParticipationAudienceEntry.findMany({
      where: { tenantId, eventId, event: clubEventAudienceEventWhere(tenantId) },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: { id: true, kind: true },
    }),
  ]);

  // A stale assignment remains removable without returning its target ID or
  // label. Only the independently validated projection can resolve a target.
  const visibleById = new Map(rows.map((row) => [row.id, row]));
  return metadata.map((entry) => {
    const row = visibleById.get(entry.id);
    if (!row) return { ...entry, referenceId: "", label: "—" };
    if (row.kind === "PERSON" && row.person) {
      return {
        id: row.id,
        kind: row.kind,
        referenceId: row.person.id,
        label: formatPersonName(row.person),
      };
    }
    if (row.kind === "TEAM" && row.team) {
      return { id: row.id, kind: row.kind, referenceId: row.team.id, label: row.team.name };
    }
    if (row.kind === "ORG_UNIT" && row.orgUnit) {
      return { id: row.id, kind: row.kind, referenceId: row.orgUnit.id, label: row.orgUnit.name };
    }
    if (row.kind === "ROLE" && row.role) {
      return { id: row.id, kind: row.kind, referenceId: row.role.id, label: row.role.name };
    }
    return { id: row.id, kind: row.kind, referenceId: "", label: "—" };
  });
}

export async function resolveClubEventInviteePersonIds(
  tenantId: string,
  eventId: string,
): Promise<string[]> {
  const entries = await prisma.eventParticipationAudienceEntry.findMany({
    where: clubEventAudienceEntryWhere(tenantId, [eventId]),
    select: {
      kind: true,
      personId: true,
      teamId: true,
      orgUnitId: true,
      roleId: true,
    },
  });

  return expandClubEventAudience(tenantId, entries);
}

export async function expandClubEventAudience(
  tenantId: string,
  entries: readonly ClubEventAudienceReference[],
): Promise<string[]> {
  const personIds: string[] = [];
  const teamIds: string[] = [];
  const orgUnitIds: string[] = [];
  const roleIds: string[] = [];

  for (const entry of entries) {
    if (entry.kind === "PERSON" && entry.personId) personIds.push(entry.personId);
    if (entry.kind === "TEAM" && entry.teamId) teamIds.push(entry.teamId);
    if (entry.kind === "ORG_UNIT" && entry.orgUnitId) orgUnitIds.push(entry.orgUnitId);
    if (entry.kind === "ROLE" && entry.roleId) roleIds.push(entry.roleId);
  }

  const [direct, fromTeams, fromOrgUnits, fromRoles] = await Promise.all([
    personIds.length ? prisma.person.findMany({
      where: { ...clubEventAudiencePersonWhere(tenantId), id: { in: [...new Set(personIds)] } },
      select: { id: true },
    }) : Promise.resolve([]),
    resolveTeamAudiencePersonIds(tenantId, teamIds),
    resolveOrgUnitAudiencePersonIds(tenantId, orgUnitIds),
    resolveRoleAudiencePersonIds(tenantId, roleIds),
  ]);

  return [...new Set([...direct.map((person) => person.id), ...fromTeams, ...fromOrgUnits, ...fromRoles])];
}

type AudienceTarget = {
  kind: EventParticipationAudienceKind;
  personId?: string | null;
  teamId?: string | null;
  orgUnitId?: string | null;
  roleId?: string | null;
};

function audienceData(tenantId: string, eventId: string, input: AudienceTarget, actorUserId: string) {
  return {
    tenantId,
    eventId,
    kind: input.kind,
    personId: input.kind === "PERSON" ? input.personId?.trim() || null : null,
    teamId: input.kind === "TEAM" ? input.teamId?.trim() || null : null,
    orgUnitId: input.kind === "ORG_UNIT" ? input.orgUnitId?.trim() || null : null,
    roleId: input.kind === "ROLE" ? input.roleId?.trim() || null : null,
    createdByUserId: actorUserId,
  };
}

async function assertValidAudienceTarget(db: Prisma.TransactionClient, data: ReturnType<typeof audienceData>) {
  const { tenantId } = data;
  switch (data.kind) {
    case "PERSON":
      if (!data.personId || !await db.person.findFirst({ where: { ...clubEventAudiencePersonWhere(tenantId), id: data.personId }, select: { id: true } })) throw new Error("INVALID_PERSON");
      break;
    case "TEAM":
      if (!data.teamId || !await db.team.findFirst({ where: { ...clubEventAudienceTeamWhere(tenantId), id: data.teamId }, select: { id: true } })) throw new Error("INVALID_TEAM");
      break;
    case "ORG_UNIT":
      if (!data.orgUnitId || !await db.orgUnit.findFirst({ where: { ...activeRootedOrgUnitWhere(tenantId), id: data.orgUnitId }, select: { id: true } })) throw new Error("INVALID_ORG_UNIT");
      break;
    case "ROLE":
      if (!data.roleId || !await db.role.findFirst({ where: { ...clubEventAudienceRoleWhere(tenantId), id: data.roleId }, select: { id: true } })) throw new Error("INVALID_ROLE");
      break;
    default:
      throw new Error("INVALID_AUDIENCE_KIND");
  }
}

export async function replaceClubEventAudiencePerson(
  tenantId: string,
  eventId: string,
  personId: string,
  actorUserId: string,
  authenticatedActorUserId = actorUserId,
): Promise<void> {
  const data = audienceData(tenantId, eventId, { kind: "PERSON", personId }, actorUserId);
  const previousEntries = await prisma.$transaction(async (tx) => {
    await assertClubEventAudienceManage(tenantId, actorUserId, tx);
    await assertClubEventWritable(tx, tenantId, eventId);
    await assertValidAudienceTarget(tx, data);
    const previous = await tx.eventParticipationAudienceEntry.findMany({
      where: { ...clubEventAudienceEntryWhere(tenantId, [eventId]), kind: "PERSON" },
      select: clubEventAudienceReferenceSelect,
    });
    const removed = await tx.eventParticipationAudienceEntry.deleteMany({
      where: { tenantId, eventId, kind: "PERSON" },
    });
    const added = await tx.eventParticipationAudienceEntry.create({ data, select: { id: true } });
    await writeAuditRecord(tx, {
      tenantId, actorUserId: authenticatedActorUserId, effectiveUserId: actorUserId,
      moduleKey: "events", entityType: "ClubEventParticipationAudience", entityId: eventId,
      action: "club-event.audience.replace-person",
      beforeJson: { count: removed.count },
      afterJson: { count: 1, entryId: added.id, kind: "PERSON" },
    });
    return previous;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  scheduleAudienceRefresh(tenantId, eventId, previousEntries);
}

export async function addClubEventAudienceEntry(
  tenantId: string,
  eventId: string,
  input: AudienceTarget,
  actorUserId: string,
  authenticatedActorUserId = actorUserId,
): Promise<void> {
  const data = audienceData(tenantId, eventId, input, actorUserId);
  await prisma.$transaction(async (tx) => {
    await assertClubEventAudienceManage(tenantId, actorUserId, tx);
    await assertClubEventWritable(tx, tenantId, eventId);
    await assertValidAudienceTarget(tx, data);
    // Repeated requests must not duplicate a valid assignment. The existing
    // unique keys are the final concurrent duplicate guard.
    const existing = await tx.eventParticipationAudienceEntry.findFirst({
      where: { tenantId, eventId, kind: data.kind, personId: data.personId, teamId: data.teamId, orgUnitId: data.orgUnitId, roleId: data.roleId },
      select: { id: true },
    });
    if (existing) return;
    const added = await tx.eventParticipationAudienceEntry.create({ data, select: { id: true } });
    await writeAuditRecord(tx, {
      tenantId, actorUserId: authenticatedActorUserId, effectiveUserId: actorUserId,
      moduleKey: "events", entityType: "ClubEventParticipationAudience", entityId: eventId,
      action: "club-event.audience.add",
      afterJson: { entryId: added.id, kind: data.kind },
    });
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  scheduleAudienceRefresh(tenantId, eventId);
}

export async function removeClubEventAudienceEntry(
  tenantId: string,
  eventId: string,
  entryId: string,
  actorUserId: string,
  authenticatedActorUserId = actorUserId,
): Promise<void> {
  const previousEntries = await prisma.$transaction(async (tx) => {
    await assertClubEventAudienceManage(tenantId, actorUserId, tx);
    await assertClubEventWritable(tx, tenantId, eventId);
    const previous = await tx.eventParticipationAudienceEntry.findMany({
      where: { ...clubEventAudienceEntryWhere(tenantId, [eventId]), id: entryId },
      select: clubEventAudienceReferenceSelect,
    });
    // Match the actual parent from the URL as well as the tenant and entry.
    // Invalid historical target links may still be safely removed by an
    // authorized manager who already knows the entry in this exact event.
    const result = await tx.eventParticipationAudienceEntry.deleteMany({
      where: { id: entryId, tenantId, eventId, event: clubEventAudienceEventWhere(tenantId) },
    });
    if (result.count !== 1) throw new Error("ENTRY_NOT_FOUND");
    await writeAuditRecord(tx, {
      tenantId, actorUserId: authenticatedActorUserId, effectiveUserId: actorUserId,
      moduleKey: "events", entityType: "ClubEventParticipationAudience", entityId: eventId,
      action: "club-event.audience.remove",
      beforeJson: { entryId },
      afterJson: { removed: true },
    });
    return previous;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  scheduleAudienceRefresh(tenantId, eventId, previousEntries);
}

async function assertClubEventWritable(db: Prisma.TransactionClient, tenantId: string, eventId: string): Promise<void> {
  const event = await db.event.findFirst({
    where: { ...clubEventAudienceEventWhere(tenantId), id: eventId },
    select: { id: true, status: true },
  });
  if (!event) throw new ClubEventNotFoundError();
  if (event.status === "ARCHIVED") throw new Error("EVENT_ARCHIVED");
}

function scheduleAudienceRefresh(
  tenantId: string,
  eventId: string,
  previous: readonly ClubEventAudienceReference[] = [],
) {
  void notifyPersonalDashboardForClubEventAudience(tenantId, eventId, previous).catch(() => {
    console.warn("[club-event-audience] Dashboard refresh could not be queued.");
  });
}
