import { afterAll, beforeAll, expect, it, vi } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { accessDatabase } from "../../../../scripts/stage/access-memory.mjs";
import { loadWorkspaceActorMembership } from "../membership-resolution";
import { actorMatchesAudience } from "../audience-match";
import { createWorkspaceActorContext, canWorkspaceView } from "../workspace-authorization";
import { createEmptyWorkspaceResourceGraph } from "../resource-graph";
import { evaluateGrantLevelForActor, resolveTenantDocumentationActor } from "@/lib/tenant-documentation/authorization";
import { PERMISSIONS } from "@/lib/permissions/permissions";

const holder = vi.hoisted(() => ({ db: null as PrismaClient | null }));
vi.mock("@/lib/db/prisma", () => ({
  get prisma() {
    if (!holder.db) throw new Error("Disposable DB unavailable");
    return holder.db;
  },
}));
let fixture: Awaited<ReturnType<typeof accessDatabase>>;
const load = (personId = "coach-person", userId = "coach") =>
  loadWorkspaceActorMembership("alpha", personId, userId);
const now = new Date();
const yesterday = new Date(+now - 86400000);
const tomorrow = new Date(+now + 86400000);

beforeAll(async () => {
  fixture = await accessDatabase();
  const db = fixture.db;
  holder.db = db;
  await db.tenant.createMany({ data: ["alpha", "beta"].map(id => ({ id, key: id, name: id })) });
  await db.user.createMany({ data: ["coach", "other", "inactive", "revoked"].map(id => ({
    id, email: id + "@fixture.invalid", firstName: "Synthetic", lastName: id,
    passwordHash: "fixture-not-a-login", isActive: id !== "inactive",
  })) });
  await db.tenantMembership.createMany({ data: ["coach", "other", "inactive", "revoked"].map(userId => ({
    tenantId: "alpha", userId, isActive: userId !== "revoked",
  })) });
  await db.person.createMany({ data: [
    ...["coach", "other", "revoked"].map(userId => ({
      id: userId + "-person", userId, tenantId: "alpha", firstName: "Synthetic", lastName: userId,
    })),
    { id: "foreign-person", tenantId: "beta", firstName: "Synthetic", lastName: "Foreign" },
    { id: "inactive-person", tenantId: "alpha", firstName: "Synthetic", lastName: "Inactive", isActive: false },
  ] });
  await db.person.create({ data: { id: "inactive-user-person", userId: "inactive", tenantId: "alpha", firstName: "Synthetic", lastName: "Inactive account" } });
  await db.season.createMany({ data: [
    { id: "current", key: "current", name: "Current", isActive: true, startDate: yesterday, endDate: tomorrow },
    { id: "former", key: "former", name: "Former", isActive: false, startDate: new Date(+now - 400 * 86400000), endDate: yesterday },
  ] });
  const units = ["primary", "secondary", "org-independent", "future", "expired", "old-org", "substituted", "archived", "inactive-root", "sibling", "foreign"];
  await db.orgUnit.createMany({ data: units.map(id => ({
    id, tenantId: id === "foreign" ? "beta" : "alpha", name: id, key: id,
    status: id === "inactive-root" ? "INACTIVE" as const : "ACTIVE" as const,
    archivedAt: id === "archived" ? yesterday : null,
  })) });
  await db.orgUnit.create({ data: { id: "hidden-branch", tenantId: "alpha", name: "Hidden", key: "hidden", parentId: "inactive-root" } });
  await db.orgUnit.create({ data: { id: "foreign-branch", tenantId: "alpha", name: "Foreign parent", key: "foreign-parent", parentId: "foreign" } });
  await db.orgUnitMembership.createMany({ data: [
    { orgUnitId: "primary" },
    { orgUnitId: "future", startsAt: tomorrow },
    { orgUnitId: "expired", endsAt: yesterday },
    { orgUnitId: "old-org", seasonId: "former" },
    { orgUnitId: "substituted", userId: "other" },
    { orgUnitId: "archived" },
    { orgUnitId: "hidden-branch" },
    { orgUnitId: "foreign" },
    { orgUnitId: "foreign-branch" },
  ].map(row => ({ tenantId: "alpha", personId: "coach-person", ...row })) });
  const teams = ["own", "second", "player", "old", "archived", "disabled", "wrong-unit", "seasonless", "role-own", "role-second", "foreign"];
  await db.team.createMany({ data: teams.map(id => ({
    id, tenantId: id === "foreign" ? "beta" : "alpha", slug: id, name: id,
    isActive: id !== "disabled", category: "JUNIOREN",
  })) });
  await db.teamSeason.createMany({ data: teams.map(id => ({
    id: id + "-season", teamId: id, seasonId: id === "old" ? "former" : "current", displayName: id,
    status: id === "archived" ? "ARCHIVED" as const : "ACTIVE" as const,
  })) });
  // Another current season for the formerly assigned club team must not
  // silently turn the historical trainer allocation into a current grant.
  await db.teamSeason.create({ data: { id: "old-current", teamId: "old", seasonId: "current", displayName: "Current without coach" } });
  await db.teamSeasonOrgUnit.createMany({ data: [
    { teamSeasonId: "role-own-season", orgUnitId: "primary", isPrimary: true },
    { teamSeasonId: "role-second-season", orgUnitId: "primary", isPrimary: true },
    { teamSeasonId: "role-second-season", orgUnitId: "secondary" },
    { teamSeasonId: "wrong-unit-season", orgUnitId: "primary" },
    { teamSeasonId: "seasonless-season", orgUnitId: "primary" },
  ].map(row => ({ tenantId: "alpha", ...row })) });
  await db.trainerTeamMember.createMany({ data: ["own", "second", "old", "archived", "disabled", "foreign"].map(id => ({
    personId: "coach-person", teamSeasonId: id + "-season",
  })) });
  await db.playerSquadMember.createMany({ data: [
    { personId: "coach-person", teamSeasonId: "player-season" },
    { personId: "other-person", teamSeasonId: "wrong-unit-season" },
  ] });
  await db.personAssignment.createMany({ data: [
    { functionKey: "BOARD", orgUnitId: "org-independent" },
    { functionKey: "TRAINER", orgUnitId: "primary", teamId: "role-own", seasonId: "current" },
    { functionKey: "TRAINER", orgUnitId: "secondary", teamId: "role-second", seasonId: "current" },
    { functionKey: "TRAINER", orgUnitId: "sibling", teamId: "wrong-unit", seasonId: "current" },
    { functionKey: "TRAINER", orgUnitId: "primary", teamId: "seasonless" },
    { functionKey: "TRAINER", orgUnitId: "primary", teamId: "old", seasonId: "former" },
    { functionKey: "TRAINER", orgUnitId: "foreign", teamId: "foreign", seasonId: "current" },
    { functionKey: "BOARD", orgUnitId: "hidden-branch" },
  ].map(row => ({ tenantId: "alpha", personId: "coach-person", ...row })) });
  const protectedTeams = ["own", "second", "old", "wrong-unit", "foreign", "role-second"];
  await db.workspaceFolder.createMany({ data: protectedTeams.map(teamId => ({
    id: "folder-" + teamId, tenantId: "alpha", name: teamId, accessInheritanceMode: "EXPLICIT",
  })) });
  await db.workspaceAccessGrant.createMany({ data: protectedTeams.map(teamId => ({
    tenantId: "alpha", resourceType: "FOLDER", folderId: "folder-" + teamId, subjectType: "TEAM", teamId, accessLevel: "VIEW",
  })) });
  await db.tenantDocumentationSpace.createMany({ data: protectedTeams.map(teamId => ({
    id: "space-" + teamId, tenantId: "alpha", slug: teamId, title: teamId,
  })) });
  await db.tenantDocumentationAccessGrant.createMany({ data: protectedTeams.map(teamId => ({
    tenantId: "alpha", resourceType: "SPACE", spaceId: "space-" + teamId, subjectType: "TEAM", teamId, accessLevel: "VIEW",
  })) });
}, 45_000);
afterAll(async () => { if (fixture) await fixture.close(); });

it("retains independent current trainer, player and explicitly assigned role scopes without sibling/old/foreign expansion", async () => {
  const membership = await load();
  expect([...membership.orgUnitIds]).toEqual(["primary"]);
  expect([...membership.teamIds].sort()).toEqual(["own", "player", "role-own", "role-second", "second"]);
  expect(membership.roleAssignments).toHaveLength(3);
  const actor = { tenantId: "alpha", userId: "coach", personId: "coach-person" };
  for (const teamId of ["old", "archived", "disabled", "wrong-unit", "seasonless", "foreign"]) {
    expect(actorMatchesAudience(actor, membership, { kind: "TEAM", teamId })).toBe(false);
  }
  expect(actorMatchesAudience(actor, membership, { kind: "ROLE", functionKey: "TRAINER", roleScopeOrgUnitId: "secondary", roleScopeTeamId: "role-second" })).toBe(true);
  expect(actorMatchesAudience(actor, membership, { kind: "ORG_UNIT", orgUnitId: "secondary" })).toBe(false); // placement does not grant org membership
  expect(actorMatchesAudience(actor, membership, { kind: "ROLE", functionKey: "TRAINER", roleScopeOrgUnitId: "sibling", roleScopeTeamId: "wrong-unit" })).toBe(false);
});

it("applies the same live audience to real workspace folder and documentation grants, never inventing module permission", async () => {
  const db = fixture.db;
  const actor = await createWorkspaceActorContext({
    tenantId: "alpha", userId: "coach", personId: "coach-person",
    permissionKeys: [PERMISSIONS.WORKSPACE_VIEW], isCanonicalTenantClubAdmin: false,
  });
  const documentationActor = await resolveTenantDocumentationActor({
    tenantId: "alpha", userId: "coach", permissionKeys: [PERMISSIONS.TENANT_DOCUMENTATION_VIEW],
  });
  for (const teamId of ["own", "second", "old", "wrong-unit", "foreign", "role-second"]) {
    const want = ["own", "second", "role-second"].includes(teamId);
    const folder = { resourceType: "FOLDER", folderId: "folder-" + teamId } as const;
    expect(canWorkspaceView(actor, folder)).toBe(want);
    expect(canWorkspaceView({ ...actor, permissionKeys: [] }, folder)).toBe(false);
    const grants = await db.tenantDocumentationAccessGrant.findMany({ where: { spaceId: "space-" + teamId } });
    expect(evaluateGrantLevelForActor(documentationActor, grants)).toBe(want ? "VIEW" : null);
  }
  // An independently authorized Club Admin is still evaluated by the existing
  // module policy, not required to have a trainer/player allocation.
  expect(canWorkspaceView({ ...actor, isCanonicalTenantClubAdmin: true }, { resourceType: "FOLDER", folderId: "folder-old" })).toBe(true);
});

it.each([
  ["coach-person", "other"], ["foreign-person", "coach"], ["inactive-person", "coach"],
  ["revoked-person", "revoked"], ["inactive-user-person", "inactive"],
])("does not resolve direct or dynamic grants for invalid identity %s / %s", async (personId, userId) => {
  const membership = await load(personId, userId);
  expect(membership.personId).toBeNull();
  expect(membership.teamIds.size + membership.orgUnitIds.size + membership.roleAssignments.length).toBe(0);
  const actor = await createWorkspaceActorContext({ tenantId: "alpha", userId, personId, graph: createEmptyWorkspaceResourceGraph("alpha"), permissionKeys: [PERMISSIONS.WORKSPACE_VIEW], isCanonicalTenantClubAdmin: false });
  expect(actorMatchesAudience(actor.identity, actor.membership, { kind: "PERSON", personId })).toBe(false);
});

it("scoped rights are rederived on later reads without role or ACL changes", async () => {
  const db = fixture.db;
  await db.trainerTeamMember.update({ where: { teamSeasonId_personId: { teamSeasonId: "own-season", personId: "coach-person" } }, data: { status: "ARCHIVED" } });
  try {
    const membership = await load();
    expect(membership.teamIds.has("own")).toBe(false);
    expect(membership.teamIds.has("second")).toBe(true);
  } finally {
    await db.trainerTeamMember.update({ where: { teamSeasonId_personId: { teamSeasonId: "own-season", personId: "coach-person" } }, data: { status: "ACTIVE" } });
  }
  await db.tenantMembership.update({ where: { tenantId_userId: { tenantId: "alpha", userId: "coach" } }, data: { isActive: false } });
  try {
    expect((await load()).personId).toBeNull();
  } finally {
    await db.tenantMembership.update({ where: { tenantId_userId: { tenantId: "alpha", userId: "coach" } }, data: { isActive: true } });
  }
});

it("withholds all person-based audiences if the account is revoked during projection, with a bounded six Prisma operations", async () => {
  let reads = 0;
  const db = fixture.db;
  holder.db = db.$extends({ query: { $allModels: {
    async $allOperations({ args, query }) {
      reads += 1;
      return query(args);
    },
  } } }) as unknown as PrismaClient;
  try {
    expect((await load()).personId).toBe("coach-person");
    expect(reads).toBe(6); // Prisma operations, not an SQL or latency benchmark
  } finally {
    holder.db = db;
  }
  let revoked = false;
  holder.db = db.$extends({ query: { orgUnitMembership: {
    async findMany({ args, query }) {
      const memberships = await query(args);
      await db.tenantMembership.update({
        where: { tenantId_userId: { tenantId: "alpha", userId: "coach" } },
        data: { isActive: false },
      });
      revoked = true;
      return memberships;
    },
  } } }) as unknown as PrismaClient;
  try {
    const membership = await load();
    expect(revoked).toBe(true);
    expect(membership.personId).toBeNull();
    expect(membership.teamIds.size + membership.orgUnitIds.size + membership.roleAssignments.length).toBe(0);
  } finally {
    holder.db = db;
    await db.tenantMembership.update({ where: { tenantId_userId: { tenantId: "alpha", userId: "coach" } }, data: { isActive: true } });
  }
});
