// @vitest-environment node
import type { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { accessDatabase } from "../../../../scripts/stage/access-memory.mjs";
import { buildSceActivityCreateMenuProps } from "../build-activity-create-menu-props.server";
import Training from "@/app/(admin)/dashboard/training/new/page";
import Match from "@/app/(admin)/dashboard/matchcenter/new/page";
import Tournament from "@/app/(admin)/dashboard/tournamentcenter/new/page";
import ClubEvent from "@/app/(admin)/dashboard/veranstaltungen/new/page";

const f = vi.hoisted(() => ({
  db: null as PrismaClient | null,
  session: vi.fn(), person: vi.fn(), resume: vi.fn(), load: vi.fn(), menu: vi.fn(),
}));
vi.mock("@/lib/db/prisma", () => ({
  get prisma() {
    if (!f.db) throw new Error("isolated database unavailable");
    return f.db;
  },
}));
vi.mock("@/auth", () => ({ auth: f.session }));
vi.mock("@/lib/auth/get-request-auth-session", () => ({ getRequestAuthSession: f.session }));
vi.mock("@/lib/permissions/require-any-permission", () => ({ requireAnyPermission: f.session }));
vi.mock("@/lib/permissions/require-permission", () => ({ requirePermission: f.session }));
vi.mock("@/lib/tenants/active-tenant", () => ({ getActiveTenant: async () => ({ id: "club" }) }));
vi.mock("next/navigation", () => ({ notFound: () => { throw new Error("not found"); } }));
vi.mock("next-intl/server", () => ({ getTranslations: async () => (key: string) => key }));
vi.mock("@/lib/sce/activity-governance/persistence/resolve-person-id", () => ({ resolvePersonIdForUser: f.person }));
vi.mock("@/lib/server/request-cache", () => ({ getTenantClubCrestUrlCached: async () => null }));
vi.mock("@/lib/operational/tenant-operational-duration-policy-service", () => ({
  getTenantOperationalDurationPolicy: async () => ({ TRAINING: { durationMinutes: 60 }, TOURNAMENT: { durationMinutes: 90 } }),
}));
vi.mock("@/lib/planning/planning-authorization-policy", () => ({
  createPlanningAuthorizationPolicy: () => ({ getWritableTeamIds: async () => [] }),
}));
vi.mock("@/lib/training/queries", () => ({ findTeamSeasonsForTenant: async () => [] }));
vi.mock("@/lib/facilities/queries", () => ({ getFacilitiesForTenant: f.load }));
vi.mock("../load-activity-create-surface-bundle.server", () => ({ loadSceActivityCreateSurfaceBundle: f.menu }));
vi.mock("@/lib/matchcenter/composer/load-match-composer-create-surface-props.server", () => ({
  loadMatchComposerCreateSurfaceProps: f.load,
}));
vi.mock("@/lib/tournaments/composer/load-tournament-composer-create-surface-props.server", () => ({
  loadTournamentComposerCreateSurfaceProps: f.load,
}));
vi.mock("@/lib/training/composer/load-effective-governance-server", () => ({
  loadTrainingEffectiveGovernanceForSession: async () => null,
}));
vi.mock("@/lib/training/composer/training-composer-draft-access.server", () => ({
  getTrainingComposerDraftForCreatorResume: f.resume,
}));
vi.mock("@/lib/matchcenter/composer/load-effective-governance-server", () => ({
  loadMatchEffectiveGovernanceForSession: async () => null,
}));
vi.mock("@/lib/matchcenter/composer/match-composer-draft-access.server", () => ({
  getMatchComposerDraftForCreatorResume: f.resume,
}));
vi.mock("@/lib/tournaments/composer/load-effective-governance-server", () => ({
  loadTournamentEffectiveGovernanceForSession: async () => null,
}));
vi.mock("@/lib/tournaments/composer/tournament-composer-draft-access.server", () => ({
  getTournamentComposerDraftForCreatorResume: f.resume,
}));
vi.mock("@/lib/club-events/composer/load-effective-governance-server", () => ({
  loadClubEventEffectiveGovernanceForSession: async () => null,
}));
vi.mock("@/lib/club-events/composer/club-event-composer-draft-access.server", () => ({
  getClubEventComposerDraftForCreatorResume: f.resume,
}));
vi.mock("@/components/ui/page", () => ({ PageShell: "main" }));
vi.mock("@/components/ui/patterns", () => ({ FormPagePattern: "section" }));
vi.mock("@/components/ui/ToastProvider", () => ({ ToastProvider: "div" }));
vi.mock("@/components/admin/planning/PlanningActivitiesPageFrame", () => ({ buildPlanningActivitiesBreadcrumbs: () => [] }));
vi.mock("@/components/admin/training/TrainingCreateForm", () => ({ default: "div" }));
vi.mock("@/components/admin/training/record/TrainingRecordWorkspaceShell", () => ({ default: "div" }));
vi.mock("@/components/admin/matchcenter/MatchCreateForm", () => ({ default: "div" }));
vi.mock("@/components/admin/matchcenter/record/SpieleRecordWorkspaceShell", () => ({ default: "div" }));
vi.mock("@/components/admin/tournamentcenter/TournamentCreateForm", () => ({ default: "div" }));
vi.mock("@/components/admin/tournamentcenter/record/TurniereRecordWorkspaceShell", () => ({ default: "div" }));
vi.mock("@/components/admin/shared/planning-editor/PlanningEditorShell", () => ({ default: "div" }));
vi.mock("@/components/admin/veranstaltungen/VeranstaltungCreateForm", () => ({ default: "div" }));

const user = {
  id: "member", effectiveUserId: "member", activeTenantId: "club", activeMembershipId: "m1",
  permissionKeys: ["events.manage", "trainings.manage"],
};
const menuArgs = {
  tenantId: "club", userId: "member", timeZone: "Europe/Zurich", tenantClubName: "Test", tenantLogoUrl: null,
  permissions: { training: true, match: true, tournament: true, veranstaltung: true },
};
const payload = {
  trainingComposer: { private: "training" }, matchComposer: { private: "match" },
  tournamentComposer: { private: "tournament" }, clubEventComposer: { private: "event" },
};
const pageArgs = { searchParams: Promise.resolve({ draftId: "draft" }) };
let fixture: Awaited<ReturnType<typeof accessDatabase>>;
beforeAll(async () => {
  fixture = await accessDatabase();
  const db = fixture.db;
  f.db = db;
  await db.tenant.create({ data: { id: "club", name: "Test", key: "club" } });
  await db.user.create({ data: {
    id: "member", email: "member@fixture.invalid", firstName: "Test", lastName: "User", passwordHash: "fixture-only",
  } });
  await db.tenantMembership.create({ data: { id: "m1", userId: "member", tenantId: "club" } });
  await db.permission.createMany({ data: user.permissionKeys.map(key => ({
    id: key, key, name: key, module: key === "events.manage" ? "EVENTS" as const : "TRAININGS" as const,
    grantableByAdmin: true,
  })) });
  await db.role.create({ data: { id: "role", key: "role", name: "Role", tenantId: "club", scope: "TENANT" } });
  await db.rolePermission.createMany({ data: user.permissionKeys.map(permissionId => ({ roleId: "role", permissionId })) });
  await db.userRole.create({ data: { roleId: "role", userId: "member", tenantId: "club" } });
}, 60_000);
afterAll(async () => { if (fixture) await fixture.close(); });
beforeEach(async () => {
  vi.clearAllMocks();
  f.session.mockResolvedValue({ user });
  f.person.mockResolvedValue("person");
  f.resume.mockResolvedValue({ id: "draft", draftId: "draft", payload: {} });
  f.load.mockResolvedValue([]);
  f.menu.mockResolvedValue(payload);
  await fixture.db.tenantMembership.updateMany({ where: { userId: "member" }, data: { id: "m1", isActive: true } });
  await fixture.db.userPermissionOverride.deleteMany({ where: { userId: "member" } });
});

const replaceMembership = () => fixture.db.tenantMembership.update({
  where: { id: "m1" }, data: { id: "m2" },
});
const revoke = (permissionId: string) => fixture.db.userPermissionOverride.create({
  data: { userId: "member", tenantId: "club", permissionId, effect: "DENY" },
});
const pages = [
  { label: "training", render: Training, key: "trainings.manage" },
  { label: "match", render: Match, key: "events.manage" },
  { label: "tournament", render: Tournament, key: "events.manage" },
  { label: "club event", render: ClubEvent, key: "events.manage" },
];

it.each(pages)("resumes $label for the same effective person", async ({ render }) => {
  f.session.mockResolvedValue({ user: { ...user, isImpersonating: true, actorUserId: "operator" } });
  expect(await render(pageArgs)).toBeTruthy();
  expect(f.person).toHaveBeenCalledWith("club", "member");
  expect(f.resume).toHaveBeenCalledTimes(1);
  expect(f.session).toHaveBeenCalledTimes(1);
});
it.each(pages)("blocks $label before lookup for a replaced membership", async ({ render }) => {
  await replaceMembership();
  await expect(render(pageArgs)).rejects.toThrow("not found");
  expect(f.load).not.toHaveBeenCalled();
  expect(f.resume).not.toHaveBeenCalled();
});
it.each(pages)("withholds $label after membership replacement during resume", async ({ render }) => {
  f.resume.mockImplementationOnce(async () => {
    await replaceMembership();
    return { id: "draft", draftId: "draft", payload: {} };
  });
  await expect(render(pageArgs)).rejects.toThrow("not found");
  expect(f.resume).toHaveBeenCalledOnce();
});
it.each(pages)("withholds $label after a revoke during resume", async ({ render, key }) => {
  f.resume.mockImplementationOnce(async () => {
    await revoke(key);
    return { id: "draft", draftId: "draft", payload: {} };
  });
  await expect(render(pageArgs)).rejects.toThrow("not found");
  expect(f.resume).toHaveBeenCalledOnce();
});

it.each([
  { activeTenantId: "other" }, { id: "other" }, { effectiveUserId: "other" }, { activeMembershipId: null },
  { actorUserId: "other" }, { isImpersonating: true }, { actorUserId: "member", isImpersonating: true },
])("never loads menu payloads for a mismatched session %j", async patch => {
  f.session.mockResolvedValue({ user: { ...user, ...patch } });
  const result = await buildSceActivityCreateMenuProps(menuArgs);
  expect(f.menu).not.toHaveBeenCalled();
  expect(Object.values(result.permissions).some(Boolean)).toBe(false);
  expect(JSON.stringify(result)).not.toContain("private");
});
it("withholds the entire bundle if the membership changed during the read", async () => {
  f.menu.mockImplementationOnce(async () => { await replaceMembership(); return payload; });
  const result = await buildSceActivityCreateMenuProps(menuArgs);
  expect(f.menu).toHaveBeenCalledOnce();
  expect(JSON.stringify(result)).not.toContain("private");
  expect(Object.values(result.permissions).some(Boolean)).toBe(false);
});
it("never widens the caller's requested activities or publishes a revoked payload", async () => {
  f.menu.mockImplementationOnce(async () => { await revoke("events.manage"); return payload; });
  const result = await buildSceActivityCreateMenuProps({
    ...menuArgs, permissions: { ...menuArgs.permissions, tournament: false }, reconcilePlanningHub: true,
  });
  expect(f.menu.mock.calls[0][0].permissions.tournament).toBe(false);
  expect(result.permissions).toEqual({ training: true, match: false, tournament: false, veranstaltung: false });
  expect(result.trainingComposer).toEqual(payload.trainingComposer);
  expect(result.matchComposer).toBeNull();
  expect(result.tournamentComposer).toBeNull();
  expect(result.clubEventComposer).toBeNull();
  expect(result.reconcilePlanningHub).toBe(true);
});
it("filters denied controls before invoking any composer", async () => {
  await revoke("trainings.manage");
  const result = await buildSceActivityCreateMenuProps(menuArgs);
  expect(f.menu.mock.calls[0][0].permissions.training).toBe(false);
  expect(result.trainingComposer).toBeNull();
  expect(result.matchComposer).toEqual(payload.matchComposer);
});

it("rejects a menu for the wrong effective person before loading props", async () => {
  const result = await buildSceActivityCreateMenuProps({ ...menuArgs, userId: "operator" });
  expect(f.menu).not.toHaveBeenCalled();
  expect(result.trainingComposer).toBeNull();
});
it("keeps a valid caller's selection narrow even with both grants", async () => {
  const permissions = { training: false, match: true, tournament: false, veranstaltung: false };
  const result = await buildSceActivityCreateMenuProps({ ...menuArgs, permissions });
  expect(result.permissions).toEqual(permissions);
  expect(result.trainingComposer).toBeNull();
  expect(result.matchComposer).toEqual(payload.matchComposer);
  expect(result.tournamentComposer).toBeNull();
  expect(result.clubEventComposer).toBeNull();
});
it("skips the bundle entirely after loss of all create rights", async () => {
  await revoke("trainings.manage");
  await revoke("events.manage");
  const result = await buildSceActivityCreateMenuProps(menuArgs);
  expect(f.menu).not.toHaveBeenCalled();
  expect(Object.values(result.permissions).some(Boolean)).toBe(false);
});
