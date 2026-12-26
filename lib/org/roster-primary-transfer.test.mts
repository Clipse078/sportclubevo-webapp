import type { Prisma } from "@prisma/client";
import { beforeEach, expect, test, vi } from "vitest";

const f = vi.hoisted(() => ({
  supported: vi.fn(), read: vi.fn(), designate: vi.fn(), source: vi.fn(), destination: vi.fn(), exists: vi.fn(),
  create: vi.fn(), update: vi.fn(), audit: vi.fn(), serializable: vi.fn(),
}));
vi.mock("@/lib/db/prisma", () => ({ prisma: { $transaction: f.serializable } }));
vi.mock("@/lib/teams/roster-primary", () => ({
  supportsRosterPrimary: f.supported, readRosterPrimaries: f.read, assignRosterPrimary: f.designate,
}));

import { changeSquad } from "@/lib/teams/squad-change";

const tx = {
  teamSeason: { findFirst: f.destination },
  playerSquadMember: { findFirst: f.source, findUnique: f.exists, create: f.create, update: f.update },
  auditLog: { create: f.audit },
} as unknown as Prisma.TransactionClient;
const scope = { tenantId: "club", teamId: "red", teamSeasonId: "red-season", squadMemberId: "entry", actor: "editor" };
const version = "2026-12-26T12:00:00.000Z";
const change = { action: "transfer", version, shirtNumber: null, targetId: "blue-season" } as const;

beforeEach(() => {
  vi.resetAllMocks();
  f.supported.mockResolvedValue(true);
  f.read.mockResolvedValue([{ personId: "alex", teamSeasonId: "red-season", teamId: "red", name: "Rot", available: true }]);
  f.source.mockResolvedValue({
    personId: "alex", status: "ACTIVE", updatedAt: new Date(version), positionLabel: null,
    person: { dateOfBirth: new Date("2000-01-01") }, teamSeason: { seasonId: "s26" },
  });
  f.destination.mockResolvedValue({ team: { ageGroup: "Aktive" }, season: { startDate: new Date("2026-07-01") } });
  f.serializable.mockImplementation(async apply => apply(tx));
});

test("the existing team action rejects a primary move without the dedicated preview", async () => {
  expect(await changeSquad(scope, change)).toMatchObject({ status: 409 });
  expect(f.serializable).toHaveBeenCalledWith(expect.any(Function), { isolationLevel: "Serializable" });
  expect(f.create).not.toHaveBeenCalled();
  expect(f.update).not.toHaveBeenCalled();
  expect(f.designate).not.toHaveBeenCalled();
});

test("a reviewed primary transfer archives the exact source and privately designates the new row", async () => {
  expect(await changeSquad(scope, change, tx, true)).toEqual({ status: 200 });
  expect(f.create).toHaveBeenCalledWith({ data: expect.objectContaining({
    teamSeasonId: "blue-season", personId: "alex", status: "ACTIVE", isWebsiteVisible: false,
  }) });
  expect(f.update).toHaveBeenCalledWith({ where: { id: "entry" }, data: { status: "ARCHIVED", isWebsiteVisible: false, showInMatchPlan: false } });
  expect(f.designate).toHaveBeenCalledWith(tx, { tenantId: "club", seasonId: "s26", teamSeasonId: "blue-season", personId: "alex" });
  expect(f.audit).toHaveBeenCalledWith({ data: expect.objectContaining({
    action: "TRANSFER", metadataJson: expect.objectContaining({ primaryTeamMoved: true }),
  }) });
});

test("ordinary transfers still work on an unupgraded database and a stale primary review cannot be replayed", async () => {
  f.supported.mockResolvedValue(false);
  expect(await changeSquad(scope, change, tx, true)).toMatchObject({ status: 409 });
  expect(f.create).not.toHaveBeenCalled();
  expect(await changeSquad(scope, change)).toEqual({ status: 200 });
  expect(f.read).not.toHaveBeenCalled();
  expect(f.designate).not.toHaveBeenCalled();
});
