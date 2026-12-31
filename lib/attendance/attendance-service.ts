import type { AttendanceStatus } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { writeAuditRecord } from "@/lib/audit/audit-record";
import { AttendanceNotFoundError, AttendanceValidationError } from "./errors";
import { ATTENDANCE_EVENT_KINDS, ATTENDANCE_STATUSES } from "./types";
import type { AttendanceEventRef, AttendanceRecordInput } from "./types";
import { lockAttendanceScope, type AttendanceActor } from "./team-write-scope";

export class AttendanceConflictError extends Error {}
type Entry = Pick<AttendanceRecordInput, "personId" | "status" | "note">;

async function saveAttendance(
  tenantId: string, actor: AttendanceActor, teamSeasonId: string,
  event: AttendanceEventRef, entries: Entry[],
) {
  if (!ATTENDANCE_EVENT_KINDS.some(kind => kind === event.eventKind) ||
      !(event.eventKind === "TRAINING" ? event.trainingSessionId : event.eventId)?.trim()) {
    throw new AttendanceValidationError("Ungültiger Teamtermin.");
  }
  const people = entries.map(entry => entry.personId);
  if (!people.length || new Set(people).size !== people.length ||
      entries.some(row => !row.personId.trim() || !ATTENDANCE_STATUSES.some(status => status === row.status))) {
    throw new AttendanceValidationError("Ungültige oder doppelte Anwesenheitseinträge.");
  }
  const anchor = event.eventKind === "TRAINING"
    ? { trainingSessionId: event.trainingSessionId, eventId: null }
    : { trainingSessionId: null, eventId: event.eventId };
  const shared = { tenantId, teamSeasonId, eventKind: event.eventKind, ...anchor };

  return prisma.$transaction(async tx => {
    await lockAttendanceScope(tx, tenantId, actor, teamSeasonId, event, people);
    // The unique person/event key spans team seasons. Never silently repair
    // or overwrite a contradictory historical row during a sheet save.
    const records = await tx.attendanceRecord.findMany({
      where: {
        tenantId, personId: { in: people },
        ...(event.eventKind === "TRAINING" ? { trainingSessionId: event.trainingSessionId } : { eventId: event.eventId }),
      },
      select: {
        id: true, personId: true, status: true, note: true, teamSeasonId: true,
        eventKind: true, eventId: true, trainingSessionId: true, updatedAt: true,
      },
    });
    if (records.some(row => row.teamSeasonId !== teamSeasonId || row.eventKind !== event.eventKind ||
        row.trainingSessionId !== anchor.trainingSessionId || row.eventId !== anchor.eventId)) {
      throw new AttendanceConflictError();
    }

    const byPerson = new Map(records.map(row => [row.personId, row]));
    const saved: Array<{ id: string; status: AttendanceStatus }> = [];
    const select = { id: true, status: true } as const;
    // Stable write order for two staff members saving overlapping sheets.
    for (const entry of [...entries].sort((a, b) => a.personId.localeCompare(b.personId))) {
      const { personId, status } = entry;
      const before = byPerson.get(personId);
      const note = entry.note === undefined ? before?.note ?? null : entry.note?.trim() || null;
      const data = { status, note, updatedByUserId: actor.userId };
      const row = before
        ? await tx.attendanceRecord.update({
            where: { id: before.id, ...shared, personId, updatedAt: before.updatedAt }, data, select,
          })
        : await tx.attendanceRecord.create({
            data: { ...shared, ...data, personId, recordedByUserId: actor.userId }, select,
          });
      await writeAuditRecord(tx, {
        tenantId, actorUserId: actor.actorUserId, effectiveUserId: actor.userId,
        moduleKey: "attendance", entityType: "AttendanceRecord", entityId: row.id,
        action: before ? "ATTENDANCE_UPDATE" : "ATTENDANCE_RECORD",
        beforeJson: before ? { status: before.status } : undefined,
        afterJson: { status: row.status, personId, teamSeasonId, eventKind: event.eventKind, ...anchor },
        metadataJson: { noteChanged: (before?.note ?? null) !== note },
      });
      saved.push(row);
    }
    return saved;
  }, { isolationLevel: "Serializable", timeout: 10_000 });
}

export async function upsertAttendanceRecord(
  tenantId: string, actor: AttendanceActor, input: AttendanceRecordInput,
): Promise<{ id: string; status: AttendanceStatus }> {
  const [result] = await saveAttendance(tenantId, actor, input.teamSeasonId, input.event, [input]);
  return result;
}

export async function bulkUpsertEventAttendance(
  tenantId: string, actor: AttendanceActor, teamSeasonId: string, event: AttendanceEventRef, entries: Entry[],
): Promise<{ updatedCount: number }> {
  const saved = await saveAttendance(tenantId, actor, teamSeasonId, event, entries);
  return { updatedCount: saved.length };
}

export async function getAttendanceRecordById(tenantId: string, recordId: string) {
  const record = await prisma.attendanceRecord.findFirst({
    where: { id: recordId, tenantId },
  });

  if (!record) {
    throw new AttendanceNotFoundError(recordId);
  }

  return record;
}
