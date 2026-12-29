// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { roleKeys, staffCommand } from "../staff";
import { changeStaff, hasStaffAccess } from "../staff-service";
import { NextRequest } from "next/server";
import { POST as record } from "@/app/api/teams/[teamId]/team-seasons/[teamSeasonId]/attendance/records/route";
import { POST } from "@/app/api/teams/[teamId]/team-seasons/[teamSeasonId]/staff/route";

const attendance = vi.hoisted(() => vi.fn());
vi.mock("@/lib/attendance/route-helpers", () => ({ assertTeamSeasonAccess: async () => ({ id: "current" }) }));
vi.mock("@/lib/attendance/attendance-service", () => ({ upsertAttendanceRecord: attendance }));
vi.mock("@/lib/attendance/event-reference", () => ({ toAttendanceEventRef: () => ({}) }));

const rights = vi.hoisted(() => vi.fn());
vi.mock("@/lib/permissions/services/effective-permission-resolver", () => ({ readFreshRecordSources: rights }));
const db = vi.hoisted(() => ({
  $queryRaw: vi.fn(),
  auditLog: { create: vi.fn() },
  teamSeason: { findFirst: vi.fn() },
  person: { findFirst: vi.fn() },
  tenantMembership: { findFirst: vi.fn() },
  teamStaffAssignment: {
    create: vi.fn(), updateMany: vi.fn(), deleteMany: vi.fn(), findFirst: vi.fn(),
  },
}));
const gate = vi.hoisted(() => vi.fn());
vi.mock("@/lib/permissions/require-api-permission", () => ({ requireApiPermission: gate }));
vi.mock("@/lib/db/prisma", () => ({ prisma: {
  ...db, $transaction: (run: (tx: typeof db) => unknown) => run(db),
} }));

const input = { tenantId: "club", teamId: "team", teamSeasonId: "current" };
const user = { ...input, userId: "account" };
const grant = { action: "create", role: "CARE", personId: "person", readDocuments: true, recordAttendance: false } as const;
const staff = db.teamStaffAssignment;
function post(body: unknown) {
  return POST(new Request("https://example.invalid", { method: "POST", body: JSON.stringify(body) }),
    { params: Promise.resolve(input) });
}

describe("season Staff", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    db.$queryRaw.mockResolvedValue([{ key: "club" }]);
    rights.mockResolvedValue({ tenant: ["teams.manage"], denied: new Set() });
    staff.create.mockResolvedValue({ id: "new-role", revision: 1 });
    db.teamSeason.findFirst.mockResolvedValue({ id: input.teamSeasonId });
    db.person.findFirst.mockResolvedValue({ id: "person", userId: "account" });
    gate.mockResolvedValue({ ok: true, session: { user: { id: "admin", activeTenantId: "club", activeMembershipId: "membership" } } });
  });

  it.each(roleKeys)("can grant attendance alone to %s", async role => {
    expect((await post({ ...grant, role, readDocuments: false, recordAttendance: true })).status).toBe(200);
    expect(staff.create).toHaveBeenCalledWith({ data: {
      role, teamSeasonId: "current", personId: "person", readDocuments: false,
      recordAttendance: true, updatedBy: "admin",
    } });
  });

  it("rejects untrusted permissions, identities and unknown roles", () => {
    for (const extra of [{ role: "ADMIN" }, { tenantId: "other" }, { recordAttendance: "true" }, { manage: true }]) {
      expect(staffCommand.safeParse({ ...grant, ...extra }).success).toBe(false);
    }
  });

  it("requires team management", async () => {
    gate.mockResolvedValue({ ok: false, status: 403, error: "Forbidden" });
    expect((await post(grant)).status).toBe(403);
    expect(staff.create).not.toHaveBeenCalled();
  });

  it("limits creation to a current active team and active person in this tenant", async () => {
    db.person.findFirst.mockResolvedValue(null);
    expect((await post(grant)).status).toBe(404);
    expect(db.person.findFirst.mock.calls[0][0].where).toEqual({ tenantId: "club", isActive: true, id: "person" });
    expect(db.teamSeason.findFirst.mock.calls[0][0].where).toEqual({
      id: "current", teamId: "team", status: "ACTIVE", season: { isActive: true },
      team: { tenantId: "club", isActive: true },
    });
    db.teamSeason.findFirst.mockResolvedValue(null);
    expect((await post(grant)).status).toBe(404);
    expect(staff.create).not.toHaveBeenCalled();
  });

  it("rejects self-grants and duplicate assignments", async () => {
    expect(await changeStaff({ ...input, membershipId: "membership" }, "account", grant)).toBe(403);
    staff.create.mockRejectedValue({ code: "P2002" });
    expect((await post(grant)).status).toBe(409);
  });

  it("checks each right separately, including membership and season", async () => {
    staff.findFirst.mockImplementation(({ where }) => where.readDocuments ? { id: "r" } : null);
    db.tenantMembership.findFirst.mockResolvedValue({ id: "m" });
    expect(await hasStaffAccess(user, "readDocuments")).toBe(true);
    expect(await hasStaffAccess(user, "recordAttendance")).toBe(false);
    expect(staff.findFirst.mock.calls[1][0].where).toMatchObject({
      recordAttendance: true, person: { tenantId: "club", userId: "account", isActive: true },
      teamSeason: { teamId: "team", id: "current", season: { isActive: true } },
    });
    db.tenantMembership.findFirst.mockResolvedValue(null);
    expect(await hasStaffAccess(user, "readDocuments")).toBe(false);
    staff.findFirst.mockRejectedValue({ code: "P2021" });
    expect(await hasStaffAccess(user, "recordAttendance")).toBe(false);
  });

  it("updates a single revision and prevents stale removal", async () => {
    const target = { id: "r", revision: 2 };
    staff.findFirst.mockResolvedValue({ person: { userId: "account" }, personId: "person", revision: 2, role: "CARE", readDocuments: false, recordAttendance: false });
    staff.updateMany.mockResolvedValue({ count: 1 });
    expect((await post({ ...target, action: "update", role: "PHYSIO", readDocuments: true, recordAttendance: false })).status).toBe(200);
    expect(staff.updateMany.mock.calls[0][0]).toMatchObject({
      where: { ...target, teamSeason: { id: "current" } },
      data: { role: "PHYSIO", revision: { increment: 1 } },
    });
    staff.deleteMany.mockResolvedValueOnce({ count: 0 }).mockResolvedValueOnce({ count: 1 });
    expect((await post({ ...target, action: "remove" })).status).toBe(409);
    expect((await post({ ...target, revision: 3, action: "remove" })).status).toBe(200);
  });
});

it("only allows a team viewer to submit attendance while their scoped grant exists", async () => {
  const request = () => record(new NextRequest("https://example.invalid", {
    method: "POST", body: JSON.stringify({ personId: "player", status: "PRESENT" }),
  }), { params: Promise.resolve(input) });
  gate.mockResolvedValue({ ok: true, session: { user: { id: "account", activeTenantId: "club" } } });
  const deny = { ok: false, status: 403, error: "Forbidden" };
  gate.mockResolvedValueOnce(deny);
  staff.findFirst.mockResolvedValueOnce(null);
  expect((await request()).status).toBe(403);
  expect(attendance).not.toHaveBeenCalled();
  gate.mockResolvedValueOnce(deny);
  staff.findFirst.mockResolvedValueOnce({ id: "role" });
  db.tenantMembership.findFirst.mockResolvedValueOnce({ id: "member" });
  attendance.mockResolvedValue({ ok: true });
  expect((await request()).status).toBe(200);
  expect(attendance).toHaveBeenCalledOnce();
});
