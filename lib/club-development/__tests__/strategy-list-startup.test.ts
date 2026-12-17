import { expect, it, vi } from "vitest";
import { listClubStrategies } from "../club-strategy-service";

const db = vi.hoisted(() => ({
  tenant: { findUnique: vi.fn(async () => null) },
  clubStrategy: { findMany: vi.fn() },
  orgUnit: { findMany: vi.fn() },
  person: { findMany: vi.fn() },
  initiativeTargetLink: { findMany: vi.fn() },
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/db/prisma", () => ({ prisma: db }));
vi.mock("@/lib/visibility/visibility-filter", () => ({
  applyVisibilityFilter: (rows: { id: string }[]) => rows.filter(row => row.id !== "hidden"),
}));
vi.mock("../vereinsentwicklung-workspace-progress", () => ({
  TARGET_VISIBILITY_SELECT: { id: true },
  goalCompletion: () => ({ percent: 0, completedCount: 0, totalCount: 1 }),
  readGoalWork: async () => () => ({ percent: 0 }),
  formatGoalAchievementCountLabel: () => "",
  formatProgressCountLabel: () => "",
}));

const actor = { tenantId: "club", permissionKeys: ["targets.view"] } as unknown as Parameters<typeof listClubStrategies>[0];

it("loads unit labels and unique active portraits in the same round for visible goal groups", async () => {
  db.clubStrategy.findMany.mockResolvedValue(Array.from({ length: 1000 }, (_, i) => ({
    id: String(i), createdAt: new Date(0), title: "Group " + i, scopeType: "CLUB",
    scopeOrgUnitId: null, orgUnitAssignments: [{ orgUnitId: "u" }],
    responsiblePersonId: "p" + (i % 2),
    focusTargets: [{ target: { id: "visible" } }, { target: { id: "hidden" } }],
  })));
  let finish!: () => void;
  const started: string[] = [];
  db.orgUnit.findMany.mockImplementation(() => new Promise(resolve => {
    started.push("units");
    finish = () => resolve([{ id: "u", name: "Junioren" }]);
  }));
  db.person.findMany.mockImplementation(async () => {
    started.push("portraits");
    return [{ id: "p1", imageUrl: "portrait" }];
  });
  const pending = listClubStrategies(actor, { skipDelivery: true });
  await new Promise(resolve => setTimeout(resolve, 0));
  const firstRound = [...started];
  finish();
  const result = await pending;
  expect(firstRound.sort()).toEqual(["portraits", "units"]);
  expect(db.person.findMany).toHaveBeenCalledExactlyOnceWith({
    where: { tenantId: "club", isActive: true, id: { in: ["p0", "p1"] } },
    select: { id: true, imageUrl: true },
  });
  expect(db.initiativeTargetLink.findMany).not.toHaveBeenCalled();
  expect(result).toHaveLength(1000);
  expect(result[0].responsibleImage).toBeUndefined();
  expect(result[999]).toMatchObject({
    responsibleImage: "portrait", scopeOrgUnitLabel: "Junioren", focusTargetIds: ["visible"], focusTargetCount: 1,
  });
});

it("skips every read without strategy access", async () => {
  vi.clearAllMocks();
  expect(await listClubStrategies({ ...actor, permissionKeys: [] })).toEqual([]);
  expect(db.tenant.findUnique).not.toHaveBeenCalled();
  expect(db.clubStrategy.findMany).not.toHaveBeenCalled();
  expect(db.person.findMany).not.toHaveBeenCalled();
  expect(db.orgUnit.findMany).not.toHaveBeenCalled();
  expect(db.initiativeTargetLink.findMany).not.toHaveBeenCalled();
});

it("reads task links only for distinct visible targets on the strategy tab", async () => {
  vi.clearAllMocks();
  const row = {
    id: "s1", createdAt: new Date(0), title: "Group", scopeType: "CLUB",
    scopeOrgUnitId: null, orgUnitAssignments: [], responsiblePersonId: null,
    focusTargets: [{ target: { id: "visible" } }, { target: { id: "hidden" } }],
  };
  db.clubStrategy.findMany.mockResolvedValue([row, { ...row, id: "s2" }]);
  db.initiativeTargetLink.findMany.mockResolvedValue([]);
  await listClubStrategies(actor);
  expect(db.initiativeTargetLink.findMany).toHaveBeenCalledExactlyOnceWith({
    where: { tenantId: "club", targetId: { in: ["visible"] } },
    select: { initiativeId: true, targetId: true },
  });
  expect(db.orgUnit.findMany).not.toHaveBeenCalled();
  expect(db.person.findMany).not.toHaveBeenCalled();
});
