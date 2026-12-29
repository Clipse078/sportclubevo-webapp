// @vitest-environment node
import type { PrismaClient } from "@prisma/client";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { accessDatabase } from "../../../scripts/stage/access-memory.mjs";
import { GET } from "@/app/api/planning/writable-teams/route";
import { createPlanningAuthorizationPolicy } from "../planning-authorization-policy";

const state = vi.hoisted(() => ({ db: null as PrismaClient | null, auth: vi.fn() }));
vi.mock("@/auth", () => ({ auth: state.auth }));
vi.mock("@/lib/db/prisma", () => ({
  get prisma() {
    if (!state.db) throw new Error("Missing isolated fixture");
    return state.db;
  },
}));

let fixture: Awaited<ReturnType<typeof accessDatabase>>;
const context = (userId: string) => ({ userId, tenantId: "club" });
const signIn = (id: string, membership: string | null = "member-" + id) =>
  state.auth.mockResolvedValue({ user: { id, activeTenantId: "club", activeMembershipId: membership } });
const get = (domain = "match") => GET(new NextRequest("https://fixture.invalid/writable-teams?domain=" + domain));
const choices = async (domain = "match") => {
  const response = await get(domain);
  expect(response.status).toBe(200);
  const body = await response.json() as { teams: { id: string }[] };
  return body.teams.map(team => team.id).sort();
};
beforeAll(async () => {
  fixture = await accessDatabase();
  const db = fixture.db;
  state.db = db;
  await db.tenant.createMany({ data: ["club", "other"].map(id => ({ id, name: id, key: id })) });
  const users = ["subtree", "exact", "denied", "inactive", "retired", "template", "all", "none"];
  await db.user.createMany({ data: users.map(id => ({
    id, email: id + "@fixture.invalid", firstName: "Test", lastName: id,
    passwordHash: "fixture-only", isActive: id !== "inactive",
  })) });
  await db.tenantMembership.createMany({ data: users.map(userId => ({
    userId, id: "member-" + userId, tenantId: "club", isActive: userId !== "retired",
  })) });
  await db.permission.createMany({ data: ["events.manage", "trainings.manage"].map(id => ({
    id, key: id, name: id, module: id === "events.manage" ? "EVENTS" as const : "TRAININGS" as const,
    grantableByAdmin: true,
  })) });
  await db.role.createMany({ data: ["live", "template"].map(id => ({
    id, name: id, key: id, scope: "TENANT" as const, tenantId: "club", isTemplate: id === "template",
  })) });
  await db.rolePermission.createMany({ data: ["live", "template"].map(roleId => ({
    roleId, permissionId: "events.manage",
  })) });
  await db.userPermissionOverride.create({ data: {
    userId: "denied", tenantId: "club", permissionId: "events.manage", effect: "DENY",
  } });
  await db.orgUnit.createMany({ data: [
    { id: "root" }, { id: "child", parentId: "root" }, { id: "leaf", parentId: "child" },
    { id: "sibling" }, { id: "archived", parentId: "root", archivedAt: new Date() },
    { id: "former", parentId: "root", status: "INACTIVE" as const },
    { id: "under-former", parentId: "former" }, { id: "foreign", parentId: "root", tenantId: "other" },
    { id: "under-foreign", parentId: "foreign" }, { id: "too-deep", parentId: "leaf" },
  ].map(unit => ({ tenantId: "club", name: unit.id, key: unit.id, ...unit })) });
  await db.userRole.createMany({ data: users.filter(id => id !== "none").map(userId => ({
    tenantId: "club", userId, roleId: userId === "template" ? "template" : "live",
    orgUnitId: userId === "all" ? null : "root",
    scopeMode: userId === "all" ? null :
      userId === "exact" ? "THIS_ORG_UNIT" as const : "THIS_ORG_UNIT_AND_DESCENDANTS" as const,
  })) });
  const startDate = new Date("2026-10-01T00:00:00Z");
  await db.season.create({ data: {
    id: "season", key: "season", name: "Current", isActive: true, startDate, endDate: new Date(+startDate + 86400000),
  } });
  const teams = ["root", "child", "leaf", "sibling", "archived", "under-former", "foreign", "under-foreign",
    "too-deep", "disabled", "ambiguous", "bad-link", "old", "legacy", "outside"];
  await db.team.createMany({ data: teams.map(id => ({
    id, slug: id, name: id, category: "JUNIOREN" as const, isActive: id !== "disabled",
    tenantId: id === "outside" ? "other" : "club",
    orgUnitId: id === "legacy" ? "child" : "root",
  })) });
  await db.teamSeason.createMany({ data: teams.map(id => ({
    id, teamId: id, displayName: id, seasonId: "season",
    status: id === "old" ? "ARCHIVED" as const : "ACTIVE" as const,
  })) });
  await db.teamSeasonOrgUnit.createMany({ data: [
    ...teams.filter(id => id !== "legacy").map(id => ({
      teamSeasonId: id, tenantId: ["bad-link", "outside"].includes(id) ? "other" : "club",
      orgUnitId: ["disabled", "ambiguous", "bad-link", "old", "outside"].includes(id) ? "root" : id, isPrimary: true,
    })),
    { teamSeasonId: "ambiguous", tenantId: "club", orgUnitId: "child", isPrimary: true },
  ] });
}, 60_000);
afterAll(async () => { if (fixture) await fixture.close(); });
beforeEach(() => { signIn("subtree"); });

it("returns only valid current paths, including grandchildren and the legacy fallback", async () => {
  expect(await choices()).toEqual(["child", "leaf", "legacy", "root"]);
  expect(await choices("tournament")).toEqual(["child", "leaf", "legacy", "root"]);
  expect(await choices("training")).toEqual([]);
});
it("separates exact and descendant grants", async () => {
  signIn("exact");
  expect(await choices()).toEqual(["root"]);
});
it("preserves coordinator access to active club teams", async () => {
  signIn("all");
  const result = await choices();
  expect(result).toContain("sibling");
  expect(result).not.toContain("outside");
  expect(result).not.toContain("disabled");
});
it.each(["inactive", "retired", "template", "denied", "none"])("does not derive scoped rights for %s", async userId => {
  const policy = createPlanningAuthorizationPolicy(fixture.db);
  expect(await policy.getWritableTeamIds(context(userId), "match")).toEqual([]);
});
it.each(["disabled", "ambiguous", "old", "bad-link", "foreign", "under-foreign", "under-former", "archived", "too-deep"])(
  "keeps the direct scoped permission check closed for %s", async teamId => {
    const policy = createPlanningAuthorizationPolicy(fixture.db);
    const result = await policy.canCreateForTeam(context("subtree"), "match", teamId);
    expect(result.allowed).toBe(false);
  },
);
it.each(["retired", "inactive"])("rejects an inactive session for %s", async id => {
  signIn(id);
  expect((await get()).status).toBe(403);
});
it("requires the correct user, active membership and session", async () => {
  for (const membership of [null, "member-exact", "replaced"]) {
    signIn("subtree", membership);
    expect((await get()).status).toBe(403);
  }
  state.auth.mockResolvedValue({ user: {
    id: "none", effectiveUserId: "subtree", activeTenantId: "club", activeMembershipId: "member-subtree",
  } });
  expect((await get()).status).toBe(403);
  state.auth.mockResolvedValue(null);
  expect((await get()).status).toBe(401);
});
it("does not cache user-specific lists or invalid requests", async () => {
  for (const domain of ["match", "training", "other"]) {
    const response = await get(domain);
    expect(response.status).toBe(domain === "other" ? 400 : 200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
  }
});

it.each(["membership", "permission"])("withholds loaded teams after %s revocation", async reason => {
  const db = fixture.db;
  let hit = false;
  const scoped = db.$extends({ query: { team: {
    async findMany({ args, query }) {
      const rows = await query(args);
      if (!hit && args.select?.name) {
        hit = true;
        if (reason === "membership") {
          await db.tenantMembership.update({ where: { id: "member-subtree" }, data: { id: "replacement" } });
        } else {
          await db.userPermissionOverride.create({ data: {
            userId: "subtree", tenantId: "club", permissionId: "events.manage", effect: "DENY",
          } });
        }
      }
      return rows;
    },
  } } });
  state.db = scoped as unknown as PrismaClient;
  try {
    const response = await get();
    expect(hit).toBe(true);
    expect(response.status).toBe(403);
    expect(await response.text()).not.toContain("child");
  } finally {
    state.db = db;
    await db.tenantMembership.updateMany({ where: { id: "replacement" }, data: { id: "member-subtree" } });
    await db.userPermissionOverride.deleteMany({ where: { userId: "subtree" } });
  }
});

it("uses only the effective user's scope for a consistent impersonation session", async () => {
  const user = {
    id: "exact", effectiveUserId: "exact", actorUserId: "all", isImpersonating: true,
    activeTenantId: "club", activeMembershipId: "member-exact",
  };
  state.auth.mockResolvedValue({ user });
  expect(await choices()).toEqual(["root"]);
  for (const invalid of [
    { id: undefined }, { id: "all" }, { actorUserId: undefined }, { actorUserId: "exact" },
    { isImpersonating: false }, { activeMembershipId: "member-all" },
  ]) {
    state.auth.mockResolvedValue({ user: { ...user, ...invalid } });
    expect((await get()).status).toBe(403);
  }
});

it("applies the same training grant to a unique current season and the picker", async () => {
  const db = fixture.db;
  const policy = createPlanningAuthorizationPolicy(db);
  const canCreate = async (id: string) => (await policy.canCreateForTeamSeason(context("subtree"), id)).allowed;
  const grant = { roleId: "live", permissionId: "trainings.manage" };
  await db.rolePermission.create({ data: grant });
  try {
    expect(await choices("training")).toEqual(["child", "leaf", "legacy", "root"]);
    for (const id of ["child", "leaf", "legacy", "root"]) expect(await canCreate(id)).toBe(true);
    for (const id of ["old", "ambiguous", "bad-link", "disabled", "outside", "sibling", "archived"]) {
      expect(await canCreate(id)).toBe(false);
    }
    await db.teamSeason.update({ where: { id: "child" }, data: { status: "INACTIVE" } });
    expect(await canCreate("child")).toBe(true);
    const startDate = new Date("2025-10-01T00:00:00Z");
    await db.season.create({ data: {
      id: "prior", key: "prior", name: "Prior", isActive: false, startDate, endDate: new Date(+startDate + 86400000),
    } });
    await db.teamSeason.create({ data: { id: "prior-child", teamId: "child", displayName: "Prior", seasonId: "prior" } });
    expect(await canCreate("prior-child")).toBe(false);
    await db.season.update({ where: { id: "prior" }, data: { isActive: true } });
    expect(await choices("training")).not.toContain("child");
    expect(await canCreate("child")).toBe(false);
    expect(await canCreate("prior-child")).toBe(false);
  } finally {
    await db.teamSeason.deleteMany({ where: { id: "prior-child" } });
    await db.season.deleteMany({ where: { id: "prior" } });
    await db.teamSeason.update({ where: { id: "child" }, data: { status: "ACTIVE" } });
    await db.rolePermission.deleteMany({ where: grant });
  }
});
