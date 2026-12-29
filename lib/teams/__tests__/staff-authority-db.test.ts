// @vitest-environment node
import type { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { accessDatabase } from "../../../scripts/stage/access-memory.mjs";
import { POST } from "@/app/api/teams/[teamId]/team-seasons/[teamSeasonId]/staff/route";
import { changeStaff, hasStaffAccess } from "../staff-service";

const state = vi.hoisted(() => ({ db: null as PrismaClient | null, auth: vi.fn() }));
vi.mock("@/auth", () => ({ auth: state.auth }));
vi.mock("@/lib/db/prisma", () => ({
  get prisma() {
    if (!state.db) throw new Error("Missing isolated staff fixture");
    return state.db;
  },
}));

let fixture: Awaited<ReturnType<typeof accessDatabase>>;
const tenantId = "club";
const params = { teamId: "team", teamSeasonId: "current" };
const manager = { id: "editor", activeTenantId: tenantId, activeMembershipId: "membership-editor" };
const create = { action: "create", personId: "helper", role: "CARE", readDocuments: true, recordAttendance: false };
const update = { action: "update", id: "existing", revision: 1, role: "PHYSIO", readDocuments: false, recordAttendance: true };
const remove = { action: "remove", id: "existing", revision: 1 };

async function submit(body: unknown, afterGate?: () => Promise<unknown>, scope = params) {
  const request = new Request("https://fixture.invalid/staff", { method: "POST", body: JSON.stringify(body) });
  if (afterGate) {
    const read = request.json.bind(request);
    vi.spyOn(request, "json").mockImplementation(async () => {
      await afterGate();
      return read();
    });
  }
  return POST(request, { params: Promise.resolve(scope) });
}

beforeAll(async () => {
  fixture = await accessDatabase();
  const db = fixture.db;
  state.db = db;
  await db.tenant.createMany({ data: [tenantId, "elsewhere"].map(id => ({ id, key: id, name: id })) });
  const users = ["editor", "helper", "staff"];
  await db.user.createMany({ data: users.map(id => ({
    id, email: id + "@fixture.invalid", firstName: "Synthetic", lastName: id, passwordHash: "fixture",
  })) });
  await db.tenantMembership.createMany({ data: users.map(userId => ({
    id: "membership-" + userId, userId, tenantId, isActive: true,
  })) });
  await db.person.createMany({ data: [...users, "foreign"].map(id => ({
    id, firstName: "Synthetic", lastName: id, userId: id === "foreign" ? null : id,
    tenantId: id === "foreign" ? "elsewhere" : tenantId,
  })) });
  await db.permission.create({ data: {
    id: "manage", key: "teams.manage", module: "TEAMS", name: "Manager", grantableByAdmin: true,
  } });
  await db.userPermissionOverride.create({ data: {
    userId: "editor", tenantId, permissionId: "manage", effect: "ALLOW",
  } });
  await db.season.create({ data: {
    id: "season", key: "current", name: "Current", isActive: true,
    startDate: new Date("2026-07-01"), endDate: new Date("2027-06-30"),
  } });
  for (const id of ["team", "other", "foreign"]) {
    await db.team.create({ data: {
      id, name: id, slug: id, category: "JUNIOREN", tenantId: id === "foreign" ? "elsewhere" : tenantId,
    } });
    await db.teamSeason.create({ data: {
      id: id === "team" ? "current" : id, displayName: id, teamId: id, seasonId: "season", status: "ACTIVE",
    } });
  }
}, 60000);
afterAll(async () => { if (fixture) await fixture.close(); });
beforeEach(async () => {
  const db = fixture.db;
  state.auth.mockResolvedValue({ user: manager });
  await db.userPermissionOverride.updateMany({ data: { effect: "ALLOW" } });
  await db.tenantMembership.updateMany({ data: { isActive: true } });
  await db.season.updateMany({ data: { isActive: true } });
  await db.teamStaffAssignment.deleteMany();
  await db.auditLog.deleteMany();
  await db.teamStaffAssignment.create({ data: {
    id: "existing", teamSeasonId: "current", personId: "staff", role: "CARE", readDocuments: true, updatedBy: "editor",
  } });
});

async function unchanged() {
  expect(await fixture.db.teamStaffAssignment.findMany()).toEqual([expect.objectContaining({
    id: "existing", role: "CARE", readDocuments: true, recordAttendance: false, revision: 1,
  })]);
  expect(await fixture.db.auditLog.count()).toBe(0);
}

it.each([create, update, remove])("denies $action after a live management denial", async command => {
  const result = await submit(command, () => fixture.db.userPermissionOverride.updateMany({ data: { effect: "DENY" } }));
  expect(result.status).toBe(403);
  await unchanged();
});

it("rejects a withdrawn membership between authorization and the write", async () => {
  const result = await submit(update, () => fixture.db.tenantMembership.update({
    where: { id: manager.activeMembershipId }, data: { isActive: false },
  }));
  expect(result.status).toBe(403);
  await unchanged();
});

it.each([
  { activeMembershipId: null }, { activeMembershipId: "old" }, { activeMembershipId: "membership-staff" },
  { isImpersonating: true, actorUserId: "staff" }, { actorUserId: "staff" }, { id: "staff", effectiveUserId: "editor" },
])("rejects a missing, replaced or substituted session %j", async fields => {
  state.auth.mockResolvedValue({ user: { ...manager, ...fields } });
  expect((await submit(create)).status).toBe(403);
  await unchanged();
});

it("keeps self-grant, person, team and active season boundaries", async () => {
  expect((await submit({ ...create, personId: "editor" })).status).toBe(403);
  expect((await submit({ ...create, personId: "foreign" })).status).toBe(404);
  for (const teamId of ["foreign", "other"]) {
    expect((await submit(create, undefined, { teamId, teamSeasonId: teamId === "foreign" ? teamId : "current" })).status).toBe(404);
  }
  const stale = await submit(create, () => fixture.db.season.updateMany({ data: { isActive: false } }));
  expect(stale.status).toBe(404);
  await unchanged();
});

it("audits each saved revision once and keeps document and attendance rights independent", async () => {
  const db = fixture.db;
  const subject = { ...params, tenantId, userId: "staff" };
  expect((await submit(create)).status).toBe(200);
  expect((await submit(update)).status).toBe(200);
  expect((await submit(update)).status).toBe(409);
  expect(await hasStaffAccess(subject, "readDocuments")).toBe(false);
  expect(await hasStaffAccess(subject, "recordAttendance")).toBe(true);
  expect((await submit({ ...remove, revision: 2 })).status).toBe(200);
  expect(await hasStaffAccess(subject, "recordAttendance")).toBe(false);
  const logs = await db.auditLog.findMany({ where: {
    tenantId, actorUserId: "editor", entityType: "TeamStaffAssignment", moduleKey: "teams",
  } });
  expect(logs.map(row => row.action).sort()).toEqual(["CREATE", "DELETE", "UPDATE"]);
  expect(logs.find(row => row.action === "UPDATE")).toMatchObject({
    entityId: "existing", beforeJson: { readDocuments: true, recordAttendance: false, revision: 1 },
    afterJson: { readDocuments: false, recordAttendance: true, revision: 2 }, metadataJson: params,
  });
  expect(JSON.stringify(logs)).not.toContain("@fixture.invalid");
});

it("leaves one audit to the existing organisation transaction", async () => {
  await fixture.db.$transaction(async tx => {
    expect(await changeStaff({ tenantId, ...params }, manager.id, {
      action: "remove", id: "existing", revision: 1,
    }, tx)).toBe(200);
    await tx.auditLog.create({ data: {
      actorUserId: manager.id, tenantId, moduleKey: "teams", action: "DELETE",
      entityType: "TeamStaffAssignment", entityId: "existing", metadataJson: { source: "organisation" },
    } });
  });
  expect(await fixture.db.teamStaffAssignment.count()).toBe(0);
  expect(await fixture.db.auditLog.count()).toBe(1);
});

it.each([create, update, remove])("rolls back $action if its audit fails", async command => {
  const db = fixture.db;
  await db.$executeRaw`ALTER TABLE "AuditLog" ADD CONSTRAINT "fixture_staff_failure"
    CHECK ("entityType" <> 'TeamStaffAssignment')`;
  try {
    await expect(submit(command)).rejects.toThrow(/fixture_staff_failure|constraint/i);
    await unchanged();
  } finally {
    await db.$executeRaw`ALTER TABLE "AuditLog" DROP CONSTRAINT "fixture_staff_failure"`;
  }
});
