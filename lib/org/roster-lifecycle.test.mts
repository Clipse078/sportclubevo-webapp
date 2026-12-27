import { beforeEach, expect, test, vi } from "vitest";

const f = vi.hoisted(() => {
  const source = {
    id: "source-entry", status: "ACTIVE", updatedAt: new Date("2026-12-20T10:00:00Z"),
    person: { isPlayer: true, dateOfBirth: new Date("2000-01-01") },
    teamSeason: { displayName: "Rot", teamId: "red" },
  };
  const target = {
    id: "blue-season", teamId: "blue", displayName: "Blau", updatedAt: new Date("2026-12-20T10:00:00Z"),
    team: { ageGroup: "Aktive" }, season: { startDate: new Date("2026-07-01") }, playerSquadMembers: [],
  };
  return {
    actor: vi.fn(), live: vi.fn(), refresh: vi.fn(), source, target, transfer: vi.fn(), removeStaff: vi.fn(),
    supportsPrimary: vi.fn(), primaries: vi.fn(), assignPrimary: vi.fn(),
    tx: {
      teamSeason: { findFirst: vi.fn() },
      playerSquadMember: { findFirst: vi.fn(), findMany: vi.fn(), updateMany: vi.fn() },
      trainerTeamMember: { findFirst: vi.fn(), updateMany: vi.fn() },
      teamStaffAssignment: { findFirst: vi.fn() },
      auditLog: { create: vi.fn() },
    },
    transaction: vi.fn(),
  };
});
vi.mock("@/lib/db/prisma", () => ({ prisma: { ...f.tx, $transaction: f.transaction } }));
vi.mock("./roster-access", () => ({ rosterActor: f.actor, liveRosterActor: f.live }));
vi.mock("@/lib/teams/squad-change", () => ({ changeSquad: f.transfer }));
vi.mock("@/lib/teams/staff-service", () => ({ changeStaff: f.removeStaff }));
vi.mock("@/lib/teams/roster-primary", () => ({
  supportsRosterPrimary: f.supportsPrimary, readRosterPrimaries: f.primaries, assignRosterPrimary: f.assignPrimary,
}));
vi.mock("next/cache", () => ({ revalidatePath: f.refresh }));

import { previewRosterChange, saveRosterChange, type RosterChange } from "./roster-lifecycle";
const scope = { tenantId: "club", seasonId: "s26", teamSeasonId: "red-season" };
const transfer: RosterChange = { kind: "transfer", role: "player", personId: "p1", targetId: "blue-season" };
const end: RosterChange = { kind: "end", role: "trainer", personId: "p1" };
const endStaff: RosterChange = { kind: "end", role: "staff", personId: "p1", staffRole: "EQUIPMENT" };
const staff = { id: "staff-entry", revision: 3, readDocuments: false, recordAttendance: false, teamSeason: f.source.teamSeason };

beforeEach(() => {
  vi.resetAllMocks();
  f.actor.mockResolvedValue("editor");
  f.live.mockResolvedValue("editor");
  f.supportsPrimary.mockResolvedValue(false);
  f.primaries.mockResolvedValue([]);
  f.tx.teamSeason.findFirst.mockResolvedValue(f.target);
  f.tx.playerSquadMember.findFirst.mockResolvedValue(f.source);
  f.tx.playerSquadMember.findMany.mockResolvedValue([{ id: "other-entry", teamSeasonId: "yellow-season", updatedAt: f.source.updatedAt, teamSeason: { displayName: "Gelb" } }]);
  f.tx.trainerTeamMember.findFirst.mockResolvedValue(f.source);
  f.tx.playerSquadMember.updateMany.mockResolvedValue({ count: 1 });
  f.tx.trainerTeamMember.updateMany.mockResolvedValue({ count: 1 });
  f.tx.teamStaffAssignment.findFirst.mockResolvedValue(staff);
  f.removeStaff.mockResolvedValue(200);
  f.transfer.mockResolvedValue({ status: 200 });
  f.transaction.mockImplementation(async apply => apply(f.tx));
});

test("previews one exact seasonal role, protects other tenants and flags an existing target", async () => {
  const preview = await previewRosterChange(scope, transfer);
  expect(preview).toEqual({ sourceName: "Rot", targetName: "Blau", otherTeams: ["Gelb"], conflict: undefined,
    revision: expect.stringMatching(/^[a-f0-9]{64}$/), effectiveOn: expect.any(String) });
  expect(f.transaction).not.toHaveBeenCalled();
  expect(f.transfer).not.toHaveBeenCalled();
  expect(f.tx.playerSquadMember.findFirst).toHaveBeenCalledWith(expect.objectContaining({
    where: { teamSeasonId: "red-season", personId: "p1", person: { tenantId: "club", isActive: true },
      status: { in: ["ACTIVE", "INJURED", "ABSENT"] },
      teamSeason: { seasonId: "s26", status: "ACTIVE", team: { tenantId: "club", isActive: true, tenant: { status: "ACTIVE" } }, season: { isActive: true } } },
  }));
  expect(f.tx.teamSeason.findFirst).toHaveBeenCalledWith(expect.objectContaining({
    where: { id: "blue-season", teamId: { not: "red" }, seasonId: "s26", status: "ACTIVE",
      team: { tenantId: "club", isActive: true, tenant: { status: "ACTIVE" } }, season: { isActive: true } },
  }));
  f.tx.teamSeason.findFirst.mockResolvedValueOnce(null);
  expect(await previewRosterChange(scope, transfer)).toBeNull();
  f.tx.teamSeason.findFirst.mockResolvedValue({
    ...f.target, playerSquadMembers: [{ id: "already-there" }],
  });
  expect(await previewRosterChange(scope, transfer)).toMatchObject({ conflict: "Für diese Person besteht bereits ein Eintrag im Zielkader." });
  expect((await saveRosterChange(scope, transfer, preview!.revision, true)).ok).toBe(false);
  expect(f.transfer).not.toHaveBeenCalled();
});

test("delegates a confirmed transfer to the canonical transaction and refreshes both teams", async () => {
  const preview = (await previewRosterChange(scope, transfer))!;
  expect((await saveRosterChange(scope, transfer, preview.revision, false)).ok).toBe(false);
  expect(f.transaction).not.toHaveBeenCalled();
  expect(await saveRosterChange(scope, transfer, preview.revision, true)).toEqual({ ok: true });
  expect(f.transaction).toHaveBeenCalledWith(expect.any(Function), { isolationLevel: "Serializable" });
  expect(f.live).toHaveBeenCalledWith(f.tx, "club", "editor", true);
  expect(f.transfer).toHaveBeenCalledWith({
    tenantId: "club", actor: "editor", teamSeasonId: "red-season", teamId: "red", squadMemberId: "source-entry",
  }, { action: "transfer", targetId: "blue-season", version: f.source.updatedAt.toISOString(), shirtNumber: null }, f.tx, false);
  expect(f.refresh.mock.calls).toEqual([
    ["/dashboard/org-units"], ["/dashboard/teams/red", "layout"], ["/dashboard/teams/blue", "layout"],
  ]);
});

test("archives only the selected trainer role, preserving players and other seasons", async () => {
  const preview = (await previewRosterChange(scope, end))!;
  expect(await saveRosterChange(scope, end, preview.revision, true)).toEqual({ ok: true });
  expect(f.tx.trainerTeamMember.updateMany).toHaveBeenCalledWith({
    where: { id: "source-entry", personId: "p1", teamSeasonId: "red-season", status: "ACTIVE", updatedAt: f.source.updatedAt,
      person: { tenantId: "club", isActive: true },
      teamSeason: { seasonId: "s26", status: "ACTIVE", team: { tenantId: "club", isActive: true, tenant: { status: "ACTIVE" } }, season: { isActive: true } } },
    data: { status: "ARCHIVED", isWebsiteVisible: false },
  });
  expect(f.tx.playerSquadMember.updateMany).not.toHaveBeenCalled();
  expect(f.tx.auditLog.create).toHaveBeenCalledWith({ data: expect.objectContaining({
    tenantId: "club", actorUserId: "editor", entityType: "TrainerTeamMember", entityId: "source-entry", action: "ARCHIVE",
    metadataJson: { teamSeasonId: "red-season", seasonId: "s26", personId: "p1", source: "organisation" },
  }) });
});

test("rejects a changed preview, revoked permission, and a write race without refreshing", async () => {
  const finishPlayer: RosterChange = { ...end, role: "player" };
  const preview = (await previewRosterChange(scope, finishPlayer))!;
  f.tx.playerSquadMember.findFirst.mockResolvedValueOnce({ ...f.source, updatedAt: new Date("2026-12-21T10:00:00Z") });
  expect((await saveRosterChange(scope, finishPlayer, preview.revision, true)).ok).toBe(false);
  f.live.mockResolvedValueOnce(null);
  expect((await saveRosterChange(scope, finishPlayer, preview.revision, true)).ok).toBe(false);
  expect(f.tx.playerSquadMember.updateMany).not.toHaveBeenCalled();

  f.tx.playerSquadMember.updateMany.mockResolvedValueOnce({ count: 0 });
  expect((await saveRosterChange(scope, finishPlayer, preview.revision, true)).ok).toBe(false);
  expect(f.tx.auditLog.create).not.toHaveBeenCalled();
  expect(f.refresh).not.toHaveBeenCalled();
  f.actor.mockResolvedValue(null);
  expect(await previewRosterChange(scope, transfer)).toBeNull();
});

test("ends one unprivileged staff assignment using the canonical operation and audit", async () => {
  const preview = (await previewRosterChange(scope, endStaff))!;
  expect(f.tx.teamStaffAssignment.findFirst).toHaveBeenCalledWith(expect.objectContaining({
    where: {
      role: "EQUIPMENT", personId: "p1", teamSeasonId: "red-season",
      person: { tenantId: "club", isActive: true },
      teamSeason: { seasonId: "s26", status: "ACTIVE", team: { tenantId: "club", isActive: true, tenant: { status: "ACTIVE" } }, season: { isActive: true } },
    },
  }));
  expect(await saveRosterChange(scope, endStaff, preview.revision, false)).toMatchObject({ ok: false });
  expect(await saveRosterChange(scope, endStaff, preview.revision, true)).toEqual({ ok: true });
  expect(f.removeStaff).toHaveBeenCalledExactlyOnceWith({
    tenantId: "club", teamId: "red", teamSeasonId: "red-season",
  }, "editor", { action: "remove", id: "staff-entry", revision: 3 }, f.tx);
  expect(f.tx.playerSquadMember.updateMany).not.toHaveBeenCalled();
  expect(f.tx.trainerTeamMember.updateMany).not.toHaveBeenCalled();
  expect(f.tx.auditLog.create).toHaveBeenCalledWith({ data: expect.objectContaining({
    action: "DELETE", entityType: "TeamStaffAssignment", entityId: "staff-entry", beforeJson: { role: "EQUIPMENT" },
  }) });
});

test("rejects staff roles with existing or newly added grants and rejects concurrent revision changes", async () => {
  const preview = (await previewRosterChange(scope, endStaff))!;
  f.tx.teamStaffAssignment.findFirst.mockResolvedValueOnce({ ...staff, readDocuments: true });
  expect(await previewRosterChange(scope, endStaff)).toMatchObject({
    conflict: "Diese Staff-Zuweisung hat Zugriffsrechte. Bitte im Trainerteam verwalten.",
  });
  f.tx.teamStaffAssignment.findFirst.mockResolvedValueOnce({ ...staff, recordAttendance: true, revision: 4 });
  expect(await saveRosterChange(scope, endStaff, preview.revision, true)).toMatchObject({ ok: false });
  f.tx.teamStaffAssignment.findFirst.mockResolvedValueOnce({ ...staff, revision: 4 });
  expect(await saveRosterChange(scope, endStaff, preview.revision, true)).toMatchObject({ ok: false });
  expect(f.removeStaff).not.toHaveBeenCalled();
  expect(f.tx.auditLog.create).not.toHaveBeenCalled();
});

test("promotes an existing additional team only after an explicit preview and leaves both roster rows alone", async () => {
  const promote: RosterChange = { kind: "primary", role: "player", personId: "p1" };
  f.supportsPrimary.mockResolvedValue(true);
  f.primaries.mockResolvedValue([{ personId: "p1", teamSeasonId: "green-season", teamId: "green", name: "Grün" }]);
  const preview = (await previewRosterChange(scope, promote))!;
  expect(preview).toMatchObject({ sourceName: "Rot", primaryName: "Grün", sourceIsPrimary: false });
  expect((await saveRosterChange(scope, promote, preview.revision, false)).ok).toBe(false);
  f.primaries.mockResolvedValueOnce([{ personId: "p1", teamSeasonId: "red-season", teamId: "red", name: "Rot" }]);
  expect((await saveRosterChange(scope, promote, preview.revision, true)).ok).toBe(false);
  expect(f.assignPrimary).not.toHaveBeenCalled();
  expect(await saveRosterChange(scope, promote, preview.revision, true)).toEqual({ ok: true });
  expect(f.assignPrimary).toHaveBeenCalledWith(f.tx, { ...scope, personId: "p1" });
  expect(f.tx.playerSquadMember.updateMany).not.toHaveBeenCalled();
  expect(f.transfer).not.toHaveBeenCalled();
  expect(f.tx.auditLog.create).toHaveBeenCalledWith({ data: expect.objectContaining({
    action: "SET_PRIMARY_TEAM", beforeJson: { teamSeasonId: "green-season" }, afterJson: { teamSeasonId: "red-season" },
  }) });
});

test("makes a separate primary transfer explicit before invoking the canonical team change", async () => {
  f.supportsPrimary.mockResolvedValue(true);
  f.primaries.mockResolvedValue([{ personId: "p1", teamSeasonId: "red-season", teamId: "red", name: "Rot" }]);
  const preview = (await previewRosterChange(scope, transfer))!;
  expect(preview).toMatchObject({ sourceIsPrimary: true, primaryName: "Rot", targetName: "Blau" });
  expect((await saveRosterChange(scope, transfer, preview.revision, true)).ok).toBe(true);
  expect(f.transfer).toHaveBeenCalledWith(expect.anything(), expect.anything(), f.tx, true);
});

test("rejects a malformed scope before evaluating any private read or write", async () => {
  const invalid = { ...scope, tenantId: "club/elsewhere" };
  expect(await previewRosterChange(invalid, transfer)).toBeNull();
  expect(await saveRosterChange(invalid, transfer, "0".repeat(64), true)).toMatchObject({ ok: false });
  expect(f.actor).not.toHaveBeenCalled();
  expect(f.tx.playerSquadMember.findFirst).not.toHaveBeenCalled();
});

test("transfer confirmations bind the actor, birth/season context and other roster identity, not just names", async () => {
  const preview = (await previewRosterChange(scope, transfer))!;
  expect(JSON.stringify(preview)).not.toMatch(/2000-01-01|yellow-season|other-entry/);
  f.actor.mockResolvedValueOnce("other-editor");
  expect(await saveRosterChange(scope, transfer, preview.revision, true)).toMatchObject({ ok: false });
  f.tx.playerSquadMember.findFirst.mockResolvedValueOnce({ ...f.source,
    person: { ...f.source.person, dateOfBirth: new Date("2001-01-01") } });
  expect(await saveRosterChange(scope, transfer, preview.revision, true)).toMatchObject({ ok: false });
  f.tx.teamSeason.findFirst.mockResolvedValueOnce({ ...f.target, season: { startDate: new Date("2026-08-01") } });
  expect(await saveRosterChange(scope, transfer, preview.revision, true)).toMatchObject({ ok: false });
  f.tx.playerSquadMember.findMany.mockResolvedValueOnce([{ id: "replaced-entry", teamSeasonId: "yellow-season-2",
    updatedAt: f.source.updatedAt, teamSeason: { displayName: "Gelb" } }]);
  expect(await saveRosterChange(scope, transfer, preview.revision, true)).toMatchObject({ ok: false });
  expect(f.transfer).not.toHaveBeenCalled();
});
