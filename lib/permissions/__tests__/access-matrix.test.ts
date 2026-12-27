import { activeRootedOrgUnitWhere } from "@/lib/org/active-unit-tree";
import { beforeEach, expect, test, vi } from "vitest";
import { PERMISSIONS as P, type PermissionKey } from "../permissions";
import { platformOnly, separateKeys } from "../access-catalog";
import { permissionDisplayLabel } from "@/lib/roles/permission-metadata";
import { differences, editableKeys, toggleSelection } from "../access-matrix";
import { assignUnitAccess, changeUnitScope, readAccessMatrix, saveAccessMatrix } from "../access-matrix-actions";

const f = vi.hoisted(() => ({
  profiles: vi.fn(), createUnit: vi.fn(), scopeDelete: vi.fn(), scopeUpdate: vi.fn(), units: vi.fn(), actorRole: vi.fn(), gate: vi.fn(), tx: vi.fn(), membership: vi.fn(), roles: vi.fn(), catalog: vi.fn(),
  overrides: vi.fn(), write: vi.fn(), audit: vi.fn(), history: vi.fn(),
}));
vi.mock("@/lib/db/prisma", () => ({ prisma: { $transaction: f.tx } }));
vi.mock("../require-api-any-permission", () => ({ requireApiAnyPermission: f.gate }));

const session = { id: "actor", activeTenantId: "club" };
const admin = [P.USERS_VIEW, P.USERS_MANAGE_MEMBERSHIPS, ...editableKeys];
const permission = (key: string) => ({ id: key, key, scope: "TENANT", grantableByAdmin: true });
const read = () => readAccessMatrix("club", "target");
const save = (revision: string, keys: PermissionKey[]) => saveAccessMatrix("club", "target", revision, keys);
let actorKeys: PermissionKey[];
let targetKeys: PermissionKey[];
let effects: Map<string, string>;
let membershipRevision: number;
let inactive: string;
let protectedRole: boolean;

beforeEach(() => {
  vi.resetAllMocks();
  actorKeys = admin;
  targetKeys = [P.TRAININGS_VIEW];
  effects = new Map([[P.PEOPLE_VIEW, "DENY"]]);
  inactive = "";
  membershipRevision = 1;
  protectedRole = false;
  f.actorRole.mockResolvedValue({ id: "admin-role" });
  f.gate.mockResolvedValue({ ok: true, session: { user: session } });
  f.membership.mockImplementation(({ where }) =>
    where.tenantId === "club" && where.userId !== inactive && where.isActive && where.user.isActive &&
      where.tenant.status === "ACTIVE" && where.tenant.key === "example" ? { id: "active" } : null);
  f.roles.mockImplementation(({ where, select }) => {
    if (select.id) return protectedRole ? [{ id: "role", tenantId: "club", role: { key: "club_admin__example", isSystem: true, isTemplate: false } }] : [];
    const permissions = where.userId === "actor" ? actorKeys : targetKeys;
    return [{ tenantId: "club", role: { rolePermissions: permissions.map(key => ({ permission: permission(key) })) } }];
  });
  f.catalog.mockResolvedValue(editableKeys.map(permission));
  f.overrides.mockImplementation(({ where }) => where.userId === "actor" ? [] :
    [...effects].map(([key, effect]) => ({ id: key, permissionId: key, permission: permission(key), effect })));
  f.write.mockImplementation(({ create }) => effects.set(create.permissionId, create.effect));
  f.history.mockResolvedValue([]);
  f.tx.mockImplementation(async run => {
    const previous = new Map(effects);
    try {
      return await run({
        tenant: { findFirst: () => ({ key: "example", tenantMemberships: [
          { id: "t", userId: "target", updatedAt: membershipRevision },
          { id: "a", userId: "actor", updatedAt: 1 },
        ] }) },
        role: { findMany: f.profiles }, orgUnit: { findMany: f.units },
        tenantMembership: { findFirst: f.membership }, userRole: { create: f.createUnit, deleteMany: f.scopeDelete, updateMany: f.scopeUpdate, findMany: f.roles, findFirst: f.actorRole },
        permission: { findMany: f.catalog },
        userPermissionOverride: { findMany: f.overrides, upsert: f.write },
        auditLog: { findMany: f.history, create: f.audit },
      });
    } catch (error) {
      effects = previous;
      throw error;
    }
  });
});

async function initial() {
  const result = await read();
  if ("error" in result) throw new Error(result.error);
  return result.review;
}

test("manage implies read, removing read clears both, unrelated explicit denies survive reload", async () => {
  const review = await initial();
  const next = toggleSelection(review, review.current, P.TASKS_MANAGE)!;
  expect(differences(review, next).added.map(row => row.permission)).toEqual([P.TASKS_VIEW, P.TASKS_MANAGE]);
  expect(toggleSelection(review, next, P.TASKS_VIEW)).toEqual(review.current);
  expect(await save(review.revision, next)).toHaveProperty("review");
  const saved = await initial();
  expect(saved.current).toEqual(next);
  expect(effects.get(P.PEOPLE_VIEW)).toBe("DENY");
  expect(f.write).toHaveBeenCalledTimes(2);
  expect(f.tx).toHaveBeenCalledWith(expect.any(Function), { isolationLevel: "Serializable" });
  expect(f.audit).toHaveBeenCalledWith({ data: expect.objectContaining({
    entityId: "target", actorUserId: "actor", tenantId: "club", action: "PERMISSION_MATRIX_EDIT",
  }) });
  expect(f.history).toHaveBeenCalledWith(expect.objectContaining({
    where: expect.objectContaining({ tenantId: "club", entityId: "target" }),
    take: 10, select: { createdAt: true, actorUserId: true, beforeJson: true, afterJson: true },
  }));
  expect(await save(review.revision, [])).toHaveProperty("error");
  expect(f.audit).toHaveBeenCalledTimes(1);
});

test("teams management cannot be added via an ordinary paired grant or omitted from a stored grant", async () => {
  const review = await initial();
  expect(review.editable).not.toContain(P.TEAMS_MANAGE);
  expect(toggleSelection(review, review.current, P.TEAMS_MANAGE)).toBeNull();
  expect(await save(review.revision, [...review.current, P.TEAMS_VIEW, P.TEAMS_MANAGE])).toHaveProperty("error");
  expect(f.write).not.toHaveBeenCalled();
  const held = { ...review, current: [P.TEAMS_VIEW, P.TEAMS_MANAGE], editable: editableKeys };
  // Even a forged/stale client projection cannot alter the reviewed key.
  expect(toggleSelection(held, held.current, P.TEAMS_MANAGE)).toBeNull();
  expect(toggleSelection(held, held.current, P.TEAMS_VIEW)).toBeNull();
});

test("denying an inherited right only touches its override", async () => {
  const review = await initial();
  expect(await save(review.revision, [])).toHaveProperty("review");
  expect(effects.get(P.TRAININGS_VIEW)).toBe("DENY");
  expect((await initial()).current).toEqual([]);
});

test.each([P.USERS_MANAGE, P.USERS_MANAGE_MEMBERSHIPS, P.FINANCE_REPORTING_PUBLISH,
  P.TEAMS_DELETE, P.COMMUNICATION_TEAM_SEND, P.TEAMS_MANAGE])("rejects unpaired or protected %s", async key => {
  const review = await initial();
  expect(await save(review.revision, [...review.current, key])).toHaveProperty("error");
  expect(f.write).not.toHaveBeenCalled();
});

test("a non-grantable key cannot be added and the catalogue uses the tenant boundary", async () => {
  f.catalog.mockResolvedValue([permission(P.TRAININGS_VIEW), { ...permission(P.TEAMS_VIEW), grantableByAdmin: false }]);
  expect(await save((await initial()).revision, [P.TEAMS_VIEW])).toHaveProperty("error");
  expect(f.catalog).toHaveBeenCalledWith(expect.objectContaining({
    where: expect.objectContaining({ scope: "TENANT", key: { in: [...editableKeys, ...separateKeys] } }),
  }));
  expect(f.write).not.toHaveBeenCalled();
});

test("self, protected admin and last admin role never have editing controls", async () => {
  expect(await readAccessMatrix("club", "actor")).toMatchObject({ review: { editable: [] } });
  protectedRole = true;
  expect(await initial()).toMatchObject({ role: "TENANT_ADMIN", editable: [] });
  protectedRole = false;
  targetKeys = admin;
  const review = await initial();
  expect(review.role).toBe("USER"); // delegated privileges are not a system role
  expect(await save(review.revision, [])).toHaveProperty("error");
  expect(f.write).not.toHaveBeenCalled();
});

test("actor cannot delegate an unheld key or bypass revocation", async () => {
  actorKeys = [P.USERS_VIEW, P.USERS_MANAGE_MEMBERSHIPS, P.TRAININGS_VIEW];
  const review = await initial();
  expect(await save(review.revision, [...review.current, P.TEAMS_VIEW])).toHaveProperty("error");
  actorKeys = [P.USERS_VIEW];
  expect(await save(review.revision, [])).toHaveProperty("error");
  expect(f.write).not.toHaveBeenCalled();
});

test.each(["actor", "target"])("inactive %s cannot be used for read or write", async subject => {
  const review = await initial();
  inactive = subject;
  expect(await read()).toHaveProperty("error");
  expect(await save(review.revision, [])).toHaveProperty("error");
  expect(f.write).not.toHaveBeenCalled();
});

test("foreign context, unauthorised sessions and impersonation stop before the transaction", async () => {
  expect(await readAccessMatrix("another", "target")).toHaveProperty("error");
  f.gate.mockResolvedValueOnce({ ok: false });
  expect(await read()).toHaveProperty("error");
  f.gate.mockResolvedValueOnce({ ok: true, session: { user: { ...session, isImpersonating: true } } });
  expect(await read()).toHaveProperty("error");
  expect(f.tx).not.toHaveBeenCalled();
});

test("transaction aborts if audit fails or persistence disagrees with the proposed access", async () => {
  const review = await initial();
  f.audit.mockRejectedValueOnce(new Error("private database failure"));
  expect(await save(review.revision, [])).toHaveProperty("error");
  expect(effects.has(P.TRAININGS_VIEW)).toBe(false);
  f.write.mockImplementationOnce(() => undefined);
  expect(await save(review.revision, [])).toHaveProperty("error");
});

test("membership management alone never grants editor authority", async () => {
  const review = await initial();
  expect(f.actorRole).toHaveBeenCalledWith(expect.objectContaining({
    where: expect.objectContaining({ userId: "actor", orgUnitId: null, scopeMode: null,
      OR: [{ tenantId: "club", role: { key: "club_admin__example", tenantId: "club",
        scope: "TENANT", isSystem: true, isTemplate: false, isArchived: false } }],
    }),
  }));
  f.actorRole.mockResolvedValue(null);
  expect(await read()).toHaveProperty("error");
  expect(await save(review.revision, [])).toHaveProperty("error");
  expect(f.write).not.toHaveBeenCalled();
});

test("history only returns recognised feature deltas, without raw data or actor ids", async () => {
  f.history.mockResolvedValue([{ createdAt: new Date(0), actorUserId: "other-person",
    beforeJson: { permissions: [P.TEAMS_VIEW, "unknown"] },
    afterJson: { permissions: [P.TRAININGS_VIEW, P.USERS_MANAGE], note: "private" },
  }]);
  expect((await initial()).history).toEqual([{
    time: new Date(0).toISOString(), byMe: false, removed: [P.TEAMS_VIEW], added: [P.TRAININGS_VIEW],
  }]);
});

test("scoped assignments are never promoted to tenant or system grants", async () => {
  const original = f.roles.getMockImplementation()!;
  f.roles.mockImplementation(input => input.select.id ? [{
    id: "unit", tenantId: "club", orgUnitId: "org", scopeMode: "THIS_ORG_UNIT",
    role: { key: "club_admin__example", isSystem: true, isTemplate: false },
  }] : original(input));
  expect(await initial()).toMatchObject({
    role: "USER", editable: [], current: [P.TRAININGS_VIEW], scopedAssignments: null,
  });
  expect(f.units).not.toHaveBeenCalled();
  actorKeys = [...admin, P.ORG_VIEW];
  f.units.mockResolvedValueOnce([]);
  expect(await initial()).toMatchObject({ scopedAssignments: [], unavailableScopedAssignments: 1 });
  expect(f.units).toHaveBeenCalledWith(expect.objectContaining({
    where: { ...activeRootedOrgUnitWhere("club"), id: { in: ["org"] } },
    select: { id: true, name: true },
  }));
  f.units.mockResolvedValueOnce([{ id: "org", name: "Testgruppe" }]);
  expect((await initial()).scopedAssignments).toEqual([{ unit: "Testgruppe", includesChildren: false }]);
});

test("every SCE key is reviewed exactly once, platform powers never enter the tenant catalogue", () => {
  expect([...editableKeys, ...separateKeys, ...platformOnly].sort()).toEqual(Object.values(P).sort());
  expect(new Set([...editableKeys, ...separateKeys, ...platformOnly]).size).toBe(Object.values(P).length);
  for (const key of separateKeys) {
    const title = permissionDisplayLabel(key, "", "UNMAPPED");
    expect(title).not.toContain("UNMAPPED");
    expect(title).not.toEqual(key);
  }
});

test("separate access is explained without allowing its modification or exposing platform grants", async () => {
  f.catalog.mockResolvedValue([...editableKeys, P.FINANCE_APPROVE, P.PEOPLE_VIEW].map(permission));
  targetKeys = [...targetKeys, P.FINANCE_APPROVE];
  const review = await initial();
  expect(review.separate).toEqual([P.FINANCE_APPROVE]);
  expect(review.individual).toContain(P.PEOPLE_VIEW);
  expect(review.installed).not.toContain(P.USERS_MANAGE);
  expect(await save(review.revision, [...review.current, P.FINANCE_APPROVE])).toHaveProperty("error");
  expect(f.write).not.toHaveBeenCalled();
});

test("an otherwise identical reactivated membership invalidates a pending review", async () => {
  const review = await initial();
  membershipRevision++;
  expect(await save(review.revision, [])).toHaveProperty("error");
  expect(f.write).not.toHaveBeenCalled();
  expect(f.audit).not.toHaveBeenCalled();
});

test("SCE Superadmin must still hold each tenant grant, even when managing the selected club", async () => {
  const original = f.roles.getMockImplementation()!;
  f.roles.mockImplementation(input => input.where.userId === "actor" ? [{
    tenantId: null, role: { rolePermissions: [{ permission: { ...permission(P.USERS_MANAGE), scope: "PLATFORM" } }] },
  }] : original(input));
  const review = await initial();
  expect(f.actorRole).toHaveBeenCalledWith(expect.objectContaining({
    where: expect.objectContaining({
      OR: [{ tenantId: null, role: { key: "super_admin", scope: "PLATFORM", tenantId: null,
        isSystem: true, isTemplate: false, isArchived: false } }],
    }),
  }));
  expect(review.editable).toEqual([]);
  expect(await save(review.revision, [P.TEAMS_VIEW])).toHaveProperty("error");
  expect(f.write).not.toHaveBeenCalled();
});

test("a platform identity is never an editable tenant target", async () => {
  const original = f.roles.getMockImplementation()!;
  f.roles.mockImplementation(input => input.select.id ? [{
    id: "platform", tenantId: null,
    role: { key: "super_admin", isSystem: true, isTemplate: false },
  }] : original(input));
  const review = await initial();
  expect(review).toMatchObject({ role: "SCE_SUPERADMIN", editable: [] });
  expect(await save(review.revision, [])).toHaveProperty("error");
  expect(f.write).not.toHaveBeenCalled();
});

test.each([
  { code: "P2034" },
  { name: "DriverAdapterError", cause: { originalCode: "40001" } },
  { code: "P2010", meta: { code: "40P01" } },
])("a serialization conflict asks for review instead of retrying a grant (%#)", async conflict => {
  const review = await initial();
  f.tx.mockRejectedValueOnce(conflict);
  expect(await save(review.revision, [])).toMatchObject({ error: expect.stringContaining("erneut prüfen") });
  expect(f.tx).toHaveBeenCalledTimes(2);
  expect(f.write).not.toHaveBeenCalled();
});

test("no-op, duplicate keys and an unknown capability cannot create overrides", async () => {
  const review = await initial();
  expect(await save(review.revision, review.current)).toHaveProperty("review");
  for (const keys of [[P.TEAMS_VIEW, P.TEAMS_VIEW], ["unknown"]] as PermissionKey[][]) {
    expect(await save(review.revision, keys)).toHaveProperty("error");
  }
  expect(f.write).not.toHaveBeenCalled();
  expect(f.audit).not.toHaveBeenCalled();
});

test.each([
  [P.SEASONS_VIEW, P.SEASONS_MANAGE],
  [P.COMPETITIONS_VIEW, P.COMPETITIONS_MANAGE],
  [P.FACILITIES_VIEW, P.FACILITIES_MANAGE],
  [P.PLANNING_ALLOCATIONS_VIEW, P.PLANNING_ALLOCATIONS_MANAGE],
  [P.INITIATIVES_VIEW, P.INITIATIVES_MANAGE],
] as const)("editing %s includes read and leaves other capabilities unchanged", async (view, manage) => {
  const result = await read();
  if (!("review" in result)) throw new Error("Review unavailable");
  const { review } = result;
  const next = toggleSelection(review, review.current, manage);
  expect(next).toEqual([...review.current, view, manage]);
  expect(toggleSelection(review, next!, view)).toEqual(review.current);
  expect(toggleSelection({ ...review, editable: [manage] }, review.current, manage)).toBeNull();
});

test("scope edits bind the unit, membership, role and current mode without club-wide overrides", async () => {
  actorKeys = [...admin, P.ORG_VIEW, P.ROLES_ASSIGN];
  let mode = "THIS_ORG_UNIT";
  let key: PermissionKey = P.TEAMS_VIEW;
  const ordinary = f.roles.getMockImplementation()!;
  f.units.mockResolvedValue([{ id: "unit", name: "F2" }]);
  f.roles.mockImplementation(input => input.select.id ? [{
    id: "link", tenantId: "club", orgUnitId: "unit", roleId: "coach", scopeMode: mode,
    role: { key: "coach", name: "Trainer", isSystem: false, isTemplate: false,
      rolePermissions: [{ permission: permission(key) }] },
  }] : ordinary(input));
  f.scopeUpdate.mockImplementation(({ data }) => { mode = data.scopeMode; return { count: 1 }; });
  const review = await initial();
  const apply = (revision: string, id = "link") => changeUnitScope("club", "target", revision, id, true);
  expect(await apply(review.revision, "other")).toHaveProperty("error");
  key = P.TEAMS_DELETE;
  expect(await apply(review.revision)).toHaveProperty("error");
  expect((await initial()).scopedAssignments?.[0].edit).toBeUndefined();
  expect(f.scopeUpdate).not.toHaveBeenCalled();
  key = P.TEAMS_VIEW;
  expect(await apply(review.revision)).toMatchObject({ review: {
    current: [P.TRAININGS_VIEW], scopedAssignments: [{ includesChildren: true }],
  } });
  expect(f.scopeUpdate).toHaveBeenCalledWith({
    where: { tenantId: "club", userId: "target", roleId: "coach", orgUnitId: "unit", id: "link", scopeMode: "THIS_ORG_UNIT" },
    data: { scopeMode: "THIS_ORG_UNIT_AND_DESCENDANTS" },
  });
  expect(await apply(review.revision)).toHaveProperty("error");
  expect(f.scopeUpdate).toHaveBeenCalledOnce();
  expect(f.audit).toHaveBeenCalledOnce();
  expect(f.write).not.toHaveBeenCalled();
});

test("new unit assignments reject protected profiles, stale catalogues and foreign targets", async () => {
  const plain = await initial();
  const assign = (revision: string, choice: Parameters<typeof assignUnitAccess>[3]) =>
    assignUnitAccess("club", "target", revision, choice);
  expect(await assign(plain.revision, null)).toHaveProperty("error");
  expect(f.profiles).not.toHaveBeenCalled();
  actorKeys = [...admin, P.ORG_VIEW, P.ROLES_ASSIGN, P.ROLES_VIEW];
  const profile = { id: "coach", key: "coach", name: "Trainer",
    rolePermissions: [{ permission: permission(P.TEAMS_VIEW) }] };
  const unit = { id: "unit", name: "F2" };
  f.units.mockResolvedValue([unit]);
  f.profiles.mockResolvedValue([profile, { ...profile, id: "restricted",
    rolePermissions: [{ permission: permission(P.TEAMS_DELETE) }] }]);
  const review = await initial();
  const result = await assign(review.revision, null);
  if (!("options" in result) || !result.options) throw new Error("Missing options");
  expect(result.options.roles.map(role => role.id)).toEqual(["coach"]);
  expect(f.units).toHaveBeenCalledWith(expect.objectContaining({ where: activeRootedOrgUnitWhere("club") }));
  const choice = { unitId: "unit", roleId: "coach", descendants: false, catalogue: result.options.catalogue };
  for (const patch of [{ unitId: "foreign" }, { roleId: "restricted" }, { catalogue: "old" }]) {
    expect(await assign(review.revision, { ...choice, ...patch })).toHaveProperty("error");
  }
  expect(f.createUnit).not.toHaveBeenCalled();
  const original = f.roles.getMockImplementation()!;
  f.actorRole.mockImplementation(({ where }) => where.orgUnitId === null ? { id: "admin-role" } : null);
  f.createUnit.mockImplementation(({ data }) => {
    f.roles.mockImplementation(input => input.select.id ? [{ id: "link", ...data,
      role: { ...profile, isSystem: false, isTemplate: false } }] : original(input));
    return { id: "link" };
  });
  expect(await assign(review.revision, choice)).toMatchObject({ review: {
    scopedAssignments: [{ unit: "F2", includesChildren: false }], current: [P.TRAININGS_VIEW],
  } });
  expect(f.createUnit).toHaveBeenCalledWith({ data: { tenantId: "club", userId: "target",
    orgUnitId: "unit", roleId: "coach", scopeMode: "THIS_ORG_UNIT" }, select: { id: true } });
  expect(f.audit).toHaveBeenCalledOnce();
  expect(f.write).not.toHaveBeenCalled();
});

test("an inherited sensitive grant invalidates a pending ordinary edit without creating overrides", async () => {
  f.catalog.mockResolvedValue([...editableKeys, P.FINANCE_APPROVE].map(permission));
  const review = await initial();
  targetKeys = [...targetKeys, P.FINANCE_APPROVE];
  expect(await save(review.revision, [])).toHaveProperty("error");
  expect(f.write).not.toHaveBeenCalled();
  expect(f.audit).not.toHaveBeenCalled();
  const fresh = await initial();
  expect(fresh.separate).toEqual([P.FINANCE_APPROVE]);
  targetKeys = targetKeys.filter(k => k !== P.FINANCE_APPROVE);
  expect(await save(fresh.revision, [])).toHaveProperty("error");
  expect(f.write).not.toHaveBeenCalled();
});

test("catalogue changes require review even when effective ordinary rights are unchanged", async () => {
  const review = await initial();
  f.catalog.mockResolvedValue([...editableKeys.map(permission), permission(P.FINANCE_APPROVE)]);
  expect(await save(review.revision, [])).toHaveProperty("error");
  expect(f.audit).not.toHaveBeenCalled();
  expect(f.write).not.toHaveBeenCalled();
});

test("revoke exactly one selected unit assignment without losing independent access", async () => {
  actorKeys = [...admin, P.ORG_VIEW, P.ROLES_ASSIGN];
  const ordinary = f.roles.getMockImplementation()!;
  const rows = ["first", "second"].map(id => ({
    id, tenantId: "club", orgUnitId: "unit", roleId: id, scopeMode: "THIS_ORG_UNIT",
    role: { key: id, name: id, isSystem: false, isTemplate: false,
      rolePermissions: [{ permission: permission(P.TRAININGS_VIEW) }] },
  }));
  f.units.mockResolvedValue([{ id: "unit", name: "F2" }]);
  f.roles.mockImplementation(input => input.select.id ? rows : ordinary(input));
  const review = await initial();
  const revoke = (id: string) => changeUnitScope("club", "target", review.revision, id, "remove");
  expect(await revoke("unknown")).toHaveProperty("error");
  expect(f.scopeDelete).not.toHaveBeenCalled();
  f.scopeDelete.mockImplementation(({ where }) => {
    expect(where).toEqual({ id: "first", tenantId: "club", userId: "target",
      orgUnitId: "unit", roleId: "first", scopeMode: "THIS_ORG_UNIT" });
    rows.shift();
    return { count: 1 };
  });
  expect(await revoke("first")).toMatchObject({ review: {
    current: [P.TRAININGS_VIEW], scopedAssignments: [{ edit: { id: "second" } }],
  } });
  expect(await revoke("second")).toHaveProperty("error");
  expect(f.scopeDelete).toHaveBeenCalledOnce();
  expect(f.audit).toHaveBeenCalledOnce();
  expect(f.write).not.toHaveBeenCalled();
});

test("changing a role underneath an individual denial invalidates the draft even with identical effective rights", async () => {
  effects.set(P.TRAININGS_VIEW, "DENY");
  const before = await initial();
  expect(before.current).toEqual([]);
  expect(before.inherited).toEqual([P.TRAININGS_VIEW]);
  targetKeys = [];
  const after = await initial();
  expect(after.current).toEqual(before.current);
  expect(after.inherited).toEqual([]);
  expect(after.revision).not.toBe(before.revision);
  expect(await save(before.revision, [P.TEAMS_VIEW])).toHaveProperty("error");
  expect(f.write).not.toHaveBeenCalled();
  expect(f.audit).not.toHaveBeenCalled();
});

test("an ordinary event grant changes only its expected audience capability and persists", async () => {
  const before = await initial();
  const next = toggleSelection(before, before.current, P.EVENTS_MANAGE)!;
  const result = await save(before.revision, next);
  expect(result).toMatchObject({ review: {
    current: next, domainCapabilities: {
      ...before.domainCapabilities, clubEventAudience: { canView: true, canManage: true },
    },
  } });
  expect(f.write).toHaveBeenCalledTimes(2);
});

test("a newly denied domain permission invalidates a draft even when no effective key disappears", async () => {
  const before = await initial();
  effects.set(P.COMMUNICATION_INBOX_SETTINGS, "DENY");
  expect(await save(before.revision, [...before.current, P.TASKS_VIEW])).toHaveProperty("error");
  expect(f.write).not.toHaveBeenCalled();
});
