import { beforeEach, expect, it, vi } from "vitest";
import { upsertAttendanceRecord, bulkUpsertEventAttendance } from "../attendance-service";
import { AttendanceTenantMismatchError, AttendanceValidationError } from "../errors";

const db = vi.hoisted(() => ({
  attendanceRecord: { findMany: vi.fn(), create: vi.fn(), update: vi.fn() },
  auditLog: { create: vi.fn() },
}));
const lock = vi.hoisted(() => vi.fn());
vi.mock("../team-write-scope", () => ({ lockAttendanceScope: lock }));
vi.mock("@/lib/db/prisma", () => ({ prisma: {
  $transaction: (fn: (tx: typeof db) => unknown) => fn(db),
} }));

const actor = {
  userId: "user", actorUserId: "user", teamId: "team", membershipId: "member", manager: true,
};
const event = { eventKind: "TRAINING", trainingSessionId: "session" } as const;
const input = { personId: "player", teamSeasonId: "season", event, status: "PRESENT" } as const;

beforeEach(() => {
  vi.clearAllMocks();
  db.attendanceRecord.findMany.mockResolvedValue([]);
  db.attendanceRecord.create.mockResolvedValue({ id: "row", status: "PRESENT" });
});

it("creates training attendance using the locked session and exact membership", async () => {
  expect(await upsertAttendanceRecord("club", actor, input)).toEqual({ id: "row", status: "PRESENT" });
  expect(lock).toHaveBeenCalledWith(db, "club", actor, "season", event, ["player"]);
  expect(db.attendanceRecord.create).toHaveBeenCalledWith(expect.objectContaining({
    data: expect.objectContaining({
      tenantId: "club", personId: "player", teamSeasonId: "season", eventKind: "TRAINING",
      trainingSessionId: "session", eventId: null, recordedByUserId: "user",
    }),
  }));
  expect(db.auditLog.create).toHaveBeenCalledOnce();
});

it.each([new AttendanceTenantMismatchError("tenant"), new AttendanceValidationError("roster")])(
  "stops before attendance reads and writes when the scope check fails", async error => {
    lock.mockRejectedValueOnce(error);
    await expect(upsertAttendanceRecord("club", actor, input)).rejects.toBe(error);
    expect(db.attendanceRecord.findMany).not.toHaveBeenCalled();
    expect(db.attendanceRecord.create).not.toHaveBeenCalled();
    expect(db.auditLog.create).not.toHaveBeenCalled();
  },
);
it("binds the update to the original record and version", async () => {
  const updatedAt = new Date();
  const before = {
    id: "row", personId: "player", eventKind: "TRAINING", trainingSessionId: "session",
    eventId: null, teamSeasonId: "season", status: "OPEN", updatedAt, note: "Existing note",
  };
  db.attendanceRecord.findMany.mockResolvedValueOnce([before]);
  db.attendanceRecord.update.mockResolvedValueOnce({ id: "row", status: "PRESENT" });
  await upsertAttendanceRecord("club", actor, input);
  expect(db.attendanceRecord.update).toHaveBeenCalledWith(expect.objectContaining({
    where: { id: "row", tenantId: "club", teamSeasonId: "season", eventKind: "TRAINING",
      trainingSessionId: "session", eventId: null, personId: "player", updatedAt },
    data: expect.objectContaining({ note: "Existing note" }),
  }));
});
it("rejects duplicate players and club events before opening a write scope", async () => {
  await expect(bulkUpsertEventAttendance("club", actor, "season", event, [input, input]))
    .rejects.toBeInstanceOf(AttendanceValidationError);
  await expect(upsertAttendanceRecord("club", actor, {
    ...input, event: { eventKind: "CLUB_EVENT", eventId: "club-event" },
  })).rejects.toBeInstanceOf(AttendanceValidationError);
  expect(lock).not.toHaveBeenCalled();
});
