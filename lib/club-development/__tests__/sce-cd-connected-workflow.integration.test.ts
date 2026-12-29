/**
 * Connected Vereinsentwicklung workflow on disposable local Postgres.
 * Requires TaskStatus::WAITING on TEST_DATABASE_URL (see cd-task-status:disposable-migration-verify).
 */

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  ClubStrategyScopeType,
  TaskContextType,
  TaskStatus,
  TaskVisibilityScope,
  VisibilityScope,
  type PrismaClient,
} from "@prisma/client";
import { getTargetById } from "@/lib/targets/queries";
import * as visibility from "@/lib/visibility/visibility-guards";
import * as taskWorkspace from "@/lib/tasks/workspace-service";
import { reopen } from "@/components/admin/club-development/reopen";
import { createSafeTestPrismaClient } from "@/lib/test/safe-test-prisma";
import {
  applyConfiguredTestDatabaseUrlToProcessEnv,
  canRunDbMutatingIntegrationTests,
} from "@/lib/test/safe-test-database";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import type { ActorContext } from "@/lib/visibility/actor-context";
import {
  addClubStrategyFocusTarget,
  canManageClubStrategy,
  createClubStrategy,
  listClubStrategies,
  replaceClubStrategyOrgUnitAssignments,
} from "../club-strategy-service";
import { patchDevelopmentSprintMetadata } from "../sprints/sprint-lifecycle";
import { addTaskToSprint, removeTaskFromSprint } from "../sprints/sprint-service";
import {
  loadUnplannedTaskRankMap,
  persistUnplannedTaskOrder,
} from "../sprints/unplanned-task-rank";
import {
  computeStrategyDeliveryProgress,
  computeStrategyGoalAchievementProgress,
  computeTargetDeliveryProgress,
} from "../vereinsentwicklung-workspace-progress";
import { buildTaskServiceContextForActor, getTaskServiceContext } from "@/lib/tasks/server-context";
import { loadVorhabenWorkspace } from "../vorhaben-workspace";
import { patchVereinsentwicklungTaskStatus } from "../vereinsentwicklung-task-status-mutation";
import { loadSprintBoard } from "../sprints/sprint-board";
import { mapTaskStatusToBoardColumn } from "../sprints/sprint-board";

const session = vi.hoisted(() => vi.fn());
vi.mock("@/auth", () => ({ auth: session }));

vi.mock("@/lib/tasks/server-context", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/tasks/server-context")>();
  return {
    ...actual,
    getTaskServiceContext: vi.fn(),
  };
});

const describeIntegration = canRunDbMutatingIntegrationTests() ? describe : describe.skip;

const VL_INTEGRATION_PERMISSION_KEYS = [
  PERMISSIONS.TARGETS_MANAGE,
  PERMISSIONS.TARGETS_VIEW,
  PERMISSIONS.TASKS_MANAGE,
  PERMISSIONS.TASKS_VIEW,
  PERMISSIONS.INITIATIVES_VIEW,
  PERMISSIONS.INITIATIVES_MANAGE,
] as const;

async function attachPermissionsToRole(
  adminClient: PrismaClient,
  roleId: string,
  keys: readonly string[],
): Promise<void> {
  for (const key of keys) {
    const permission = await adminClient.permission.upsert({
      where: { key },
      update: {},
      create: {
        key,
        name: key,
        module: "TEAMS",
        scope: "TENANT",
        grantableByAdmin: true,
      },
      select: { id: true },
    });
    await adminClient.rolePermission.upsert({
      where: { roleId_permissionId: { roleId, permissionId: permission.id } },
      update: {},
      create: { roleId, permissionId: permission.id },
    });
  }
}

describeIntegration("PR #1017 connected workspace workflow (disposable Postgres)", () => {
  let admin: PrismaClient;
  let pool: { end: () => Promise<void> };
  let tenantId: string;
  let userId: string;
  let membershipId: string;
  let vlRoleId: string;
  let orgA: string;
  let orgB: string;
  let actor: ActorContext;

  const RUN = `cd-connected-${Date.now()}`;

  beforeAll(async () => {
    applyConfiguredTestDatabaseUrlToProcessEnv();
    const client = createSafeTestPrismaClient();
    admin = client.prisma;
    pool = client.pool;

    const waitingEnum = await admin.$queryRaw<Array<{ enumlabel: string }>>`
      SELECT e.enumlabel
      FROM pg_enum e
      JOIN pg_type t ON t.oid = e.enumtypid
      WHERE t.typname = 'TaskStatus' AND e.enumlabel = 'WAITING'
    `;
    if (waitingEnum.length === 0) {
      throw new Error(
        "TaskStatus::WAITING is missing on TEST_DATABASE_URL. " +
          "Run: TEST_DATABASE_URL=... npm run cd-task-status:disposable-migration-verify",
      );
    }

    const tenant = await admin.tenant.create({
      data: { key: `tenant-${RUN}`, name: "Connected workflow", timezone: "Europe/Zurich" },
      select: { id: true },
    });
    tenantId = tenant.id;

    const user = await admin.user.create({
      data: {
        email: `admin-${RUN}@example.invalid`,
        passwordHash: "unused",
        firstName: "Admin",
        lastName: "Tester",
        tenantId,
      },
      select: { id: true },
    });
    userId = user.id;

    const club = await admin.orgUnit.create({
      data: { tenantId, key: "club", name: "Verein", type: "CLUB", level: 0 },
      select: { id: true },
    });

    const [unitA, unitB] = await Promise.all([
      admin.orgUnit.create({
        data: {
          tenantId,
          parentId: club.id,
          key: `junioren-a-${RUN}`,
          name: "Junioren A",
          type: "DEPARTMENT",
          level: 1,
        },
        select: { id: true },
      }),
      admin.orgUnit.create({
        data: {
          tenantId,
          parentId: club.id,
          key: `junioren-b-${RUN}`,
          name: "Junioren B",
          type: "DEPARTMENT",
          level: 1,
        },
        select: { id: true },
      }),
    ]);
    orgA = unitA.id;
    orgB = unitB.id;

    membershipId = (await admin.tenantMembership.create({
      data: { tenantId, userId, isActive: true },
    })).id;

    const vlRole = await admin.role.create({
      data: {
        key: `vl-${RUN}`,
        name: "VL Integration",
        scope: "TENANT",
        tenantId,
        canAccessVereinsleitung: true,
      },
      select: { id: true },
    });
    await admin.userRole.create({
      data: { userId, roleId: vlRole.id, tenantId },
    });
    vlRoleId = vlRole.id;
    await attachPermissionsToRole(admin, vlRole.id, VL_INTEGRATION_PERMISSION_KEYS);

    actor = {
      tenantId,
      userId,
      permissionKeys: [
        PERMISSIONS.TARGETS_MANAGE,
        PERMISSIONS.TARGETS_VIEW,
        PERMISSIONS.TASKS_MANAGE,
        PERMISSIONS.TASKS_VIEW,
      ],
      roleKeys: [],
      targetGroupIds: [],
      orgUnitIds: [],
    };

    const taskCtx = await buildTaskServiceContextForActor(userId, tenantId);
    vi.mocked(getTaskServiceContext).mockResolvedValue(taskCtx);
  });

  afterAll(async () => {
    if (tenantId) {
      await admin.tenant.delete({ where: { id: tenantId } }).catch(() => undefined);
    }
    await admin.$disconnect();
    await pool.end();
  });

  it("rejects create when org scope is omitted", async () => {
    await expect(createClubStrategy(actor, userId, { title: `No scope ${RUN}` })).rejects.toThrow(
      /ORG_SCOPE_REQUIRED/i,
    );
  });

  it("creates club-wide strategy only with explicit scopeClubWide", async () => {
    await admin.clubStrategy.deleteMany({ where: { tenantId } });
    const created = await createClubStrategy(actor, userId, {
      title: `Club wide ${RUN}`,
      scopeClubWide: true,
    });

    const row = await admin.clubStrategy.findUniqueOrThrow({
      where: { id: created.id },
      include: { orgUnitAssignments: true },
    });
    expect(row.scopeType).toBe(ClubStrategyScopeType.CLUB);
    expect(row.scopeOrgUnitId).toBeNull();
    expect(row.orgUnitAssignments).toHaveLength(0);
  });

  it("allows a second titled Gesamtverein strategy while preserving the legacy row", async () => {
    await admin.clubStrategy.deleteMany({ where: { tenantId } });
    const legacy = await admin.clubStrategy.create({
      data: {
        tenantId,
        scopeType: ClubStrategyScopeType.CLUB,
        scopeOrgUnitId: null,
        title: `Legacy Gesamtverein ${RUN}`,
        createdByUserId: userId,
        updatedByUserId: userId,
      },
      select: { id: true },
    });

    const created = await createClubStrategy(actor, userId, {
      title: `Test Strategie 1 ${RUN}`,
      scopeClubWide: true,
    });

    const clubWideRows = await admin.clubStrategy.findMany({
      where: { tenantId, scopeType: ClubStrategyScopeType.CLUB, scopeOrgUnitId: null },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: { id: true, title: true },
    });
    expect(clubWideRows.map((row) => row.id)).toEqual(
      expect.arrayContaining([legacy.id, created.id]),
    );
    expect(clubWideRows).toHaveLength(2);

    const focusTarget = await admin.target.create({
      data: {
        tenantId,
        title: `Linked Ziel ${RUN}`,
        status: "ACTIVE",
        category: "GOVERNANCE",
        period: "YEAR",
        createdByUserId: userId,
        visibilityScope: VisibilityScope.ORGANISATION,
      },
      select: { id: true },
    });
    await addClubStrategyFocusTarget(actor, userId, focusTarget.id, legacy.id);
    const link = await admin.clubStrategyFocusTarget.findFirst({
      where: { tenantId, targetId: focusTarget.id },
      select: { clubStrategyId: true },
    });
    expect(link?.clubStrategyId).toBe(legacy.id);
    await addClubStrategyFocusTarget(actor, userId, focusTarget.id, legacy.id);
    expect(await admin.auditLog.count({
      where: { tenantId, actorUserId: userId, entityId: legacy.id, entityType: "ClubStrategy", action: "LINKS_UPDATE" },
    })).toBe(1);
  });

  it("creates one strategy assigned to two Org-Einheiten and filters through both", async () => {
    await admin.clubStrategy.deleteMany({ where: { tenantId } });
    const created = await createClubStrategy(actor, userId, {
      title: `Strategie ${RUN}`,
      orgUnitIds: [orgA, orgB],
      scopeClubWide: false,
    });

    const visibleA = await listClubStrategies(actor, { orgUnitId: orgA });
    const visibleB = await listClubStrategies(actor, { orgUnitId: orgB });
    expect(visibleA.some((s) => s.id === created.id)).toBe(true);
    expect(visibleB.some((s) => s.id === created.id)).toBe(true);
    expect(visibleA.filter((s) => s.id === created.id)).toHaveLength(1);
  });

  it("resolves legacy scopeOrgUnitId strategies without junction rows for reads", async () => {
    const legacy = await admin.clubStrategy.create({
      data: {
        tenantId,
        scopeType: ClubStrategyScopeType.ORG_UNIT,
        scopeOrgUnitId: orgA,
        title: `Legacy ${RUN}`,
        createdByUserId: userId,
        updatedByUserId: userId,
      },
      select: { id: true },
    });

    const visible = await listClubStrategies(actor, { orgUnitId: orgA });
    expect(visible.some((s) => s.id === legacy.id)).toBe(true);
  });

  it("denies strategy management without TARGETS_MANAGE", async () => {
    const viewOnly: ActorContext = {
      ...actor,
      permissionKeys: [PERMISSIONS.TARGETS_VIEW],
    };
    expect(canManageClubStrategy(viewOnly)).toBe(false);
    await expect(
      createClubStrategy(viewOnly, userId, { title: "Forbidden", orgUnitIds: [orgA] }),
    ).rejects.toThrow(/FORBIDDEN/i);
  });

  it("denies org-scoped strategy create for Org-Einheit outside task-manage scope", async () => {
    const scopedRole = await admin.role.create({
      data: {
        key: `vl-scoped-${RUN}`,
        name: "VL Scoped",
        scope: "TENANT",
        tenantId,
        canAccessVereinsleitung: true,
      },
      select: { id: true },
    });
    await attachPermissionsToRole(admin, scopedRole.id, [
      PERMISSIONS.TARGETS_MANAGE,
      PERMISSIONS.TARGETS_VIEW,
      PERMISSIONS.TASKS_MANAGE,
      PERMISSIONS.TASKS_VIEW,
    ]);

    const scopedUser = await admin.user.create({
      data: {
        email: `scoped-${RUN}@example.invalid`,
        passwordHash: "unused",
        firstName: "Scoped",
        lastName: "Manager",
        tenantId,
      },
      select: { id: true },
    });
    await admin.tenantMembership.create({
      data: { tenantId, userId: scopedUser.id, isActive: true },
    });
    await admin.userRole.create({
      data: { userId: scopedUser.id, roleId: scopedRole.id, tenantId, orgUnitId: orgA },
    });

    const scopedActor: ActorContext = {
      tenantId,
      userId: scopedUser.id,
      permissionKeys: [PERMISSIONS.TARGETS_MANAGE, PERMISSIONS.TASKS_MANAGE],
      roleKeys: [],
      targetGroupIds: [],
      orgUnitIds: [orgA],
    };

    await expect(
      createClubStrategy(scopedActor, scopedUser.id, {
        title: `Forbidden org ${RUN}`,
        orgUnitIds: [orgB],
      }),
    ).rejects.toThrow(/ORG_UNIT_FORBIDDEN/i);
  });

  it("replaces Org-Einheit assignments on an existing strategy", async () => {
    const dual = await admin.clubStrategy.findFirstOrThrow({
      where: { tenantId, title: `Strategie ${RUN}` },
      select: { id: true },
    });
    await replaceClubStrategyOrgUnitAssignments(actor, userId, {
      clubStrategyId: dual.id,
      orgUnitIds: [orgB],
    });

    const assignments = await admin.clubStrategyOrgUnitAssignment.findMany({
      where: { tenantId, clubStrategyId: dual.id },
      select: { orgUnitId: true },
    });
    expect(assignments.map((row) => row.orgUnitId).sort()).toEqual([orgB]);

    await replaceClubStrategyOrgUnitAssignments(actor, userId, {
      clubStrategyId: dual.id,
      orgUnitIds: [orgA, orgB],
    });
    const restored = await admin.clubStrategyOrgUnitAssignment.findMany({
      where: { tenantId, clubStrategyId: dual.id },
      select: { orgUnitId: true },
    });
    expect(restored.map((row) => row.orgUnitId).sort()).toEqual([orgA, orgB].sort());
  });

  it("links focus targets to the tenant club-wide strategy when an Org-Einheit strategy also exists", async () => {
    const clubWide = await admin.clubStrategy.findFirstOrThrow({
      where: {
        tenantId,
        scopeType: ClubStrategyScopeType.CLUB,
        scopeOrgUnitId: null,
      },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: { id: true },
    });
    await admin.clubStrategy.create({
      data: {
        tenantId,
        scopeType: ClubStrategyScopeType.ORG_UNIT,
        scopeOrgUnitId: orgB,
        title: `Org B only ${RUN}`,
        createdByUserId: userId,
        updatedByUserId: userId,
      },
    });

    const target = await admin.target.create({
      data: {
        tenantId,
        title: `Canonical pick ${RUN}`,
        status: "ACTIVE",
        category: "GOVERNANCE",
        period: "YEAR",
        createdByUserId: userId,
        visibilityScope: VisibilityScope.ORGANISATION,
      },
      select: { id: true },
    });

    await addClubStrategyFocusTarget(actor, userId, target.id);
    const link = await admin.clubStrategyFocusTarget.findFirst({
      where: { tenantId, targetId: target.id },
      select: { clubStrategyId: true },
    });
    expect(link?.clubStrategyId).toBe(clubWide.id);
  });

  it("lists TARGET-context tasks in Vorhaben workspace reads", async () => {
    const target = await admin.target.create({
      data: {
        tenantId,
        title: `Task list target ${RUN}`,
        status: "ACTIVE",
        category: "GOVERNANCE",
        period: "YEAR",
        createdByUserId: userId,
        visibilityScope: VisibilityScope.ORGANISATION,
      },
      select: { id: true, title: true },
    });
    const task = await admin.task.create({
      data: {
        tenantId,
        title: `TARGET task ${RUN}`,
        status: TaskStatus.OPEN,
        contextType: TaskContextType.TARGET,
        contextId: target.id,
        createdByUserId: userId,
        visibilityScope: TaskVisibilityScope.CLUB,
      },
      select: { id: true },
    });

    const snapshot = await loadVorhabenWorkspace(actor, {});
    const row = snapshot.tasks.find((entry) => entry.id === task.id);
    expect(row).toBeDefined();
    expect(row?.targetTitle).toBe(target.title);
    expect(row?.targetId).toBe(target.id);
  });

  it("edits phase metadata in place while preserving slug and memberships", async () => {
    const sprint = await admin.developmentSprint.create({
      data: {
        tenantId,
        slug: `phase-edit-${RUN}`,
        title: "Vorher",
        goal: "Alt",
        createdByUserId: userId,
      },
      select: { id: true, slug: true },
    });

  const task = await admin.task.create({
      data: {
        tenantId,
        title: "Membership probe",
        status: TaskStatus.OPEN,
        contextType: TaskContextType.TARGET,
        contextId: (
          await admin.target.create({
            data: {
              tenantId,
              title: "Ziel",
              status: "ACTIVE",
              category: "GOVERNANCE",
              period: "YEAR",
              createdByUserId: userId,
            },
            select: { id: true },
          })
        ).id,
        createdByUserId: userId,
        visibilityScope: TaskVisibilityScope.CLUB,
      },
      select: { id: true },
    });

    await admin.developmentSprintTaskMembership.create({
      data: { tenantId, sprintId: sprint.id, taskId: task.id },
    });

    const updated = await patchDevelopmentSprintMetadata(tenantId, sprint.id, {
      title: "Nachher",
      goal: "Neues Phasenziel",
      startsAt: new Date("2026-01-01T00:00:00.000Z"),
      endsAt: new Date("2026-03-31T00:00:00.000Z"),
    });

    expect(updated?.slug).toBe(sprint.slug);
    expect(updated?.title).toBe("Nachher");
    expect(updated?.goal).toBe("Neues Phasenziel");

    const membershipCount = await admin.developmentSprintTaskMembership.count({
      where: { tenantId, sprintId: sprint.id, removedAt: null },
    });
    expect(membershipCount).toBe(1);
  });

  it("persists Ungeplant task order across reload", async () => {
    const target = await admin.target.create({
      data: {
        tenantId,
        title: `Unplanned rank target ${RUN}`,
        status: "ACTIVE",
        category: "GOVERNANCE",
        period: "YEAR",
        createdByUserId: userId,
        visibilityScope: VisibilityScope.ORGANISATION,
      },
      select: { id: true },
    });
    const [taskA, taskB] = await Promise.all(
      ["Alpha", "Beta"].map(async (label) =>
        admin.task.create({
          data: {
            tenantId,
            title: `Unplanned ${label} ${RUN}`,
            status: TaskStatus.OPEN,
            contextType: TaskContextType.TARGET,
            contextId: target.id,
            createdByUserId: userId,
            visibilityScope: TaskVisibilityScope.CLUB,
          },
          select: { id: true },
        }),
      ),
    );

    const allowed = new Set([taskA.id, taskB.id]);
    await persistUnplannedTaskOrder(tenantId, [taskB.id, taskA.id], allowed);

    const firstLoad = await loadUnplannedTaskRankMap(tenantId, [taskA.id, taskB.id]);
    expect(firstLoad.get(taskB.id)).toBeLessThan(firstLoad.get(taskA.id)!);

    const secondLoad = await loadUnplannedTaskRankMap(tenantId, [taskA.id, taskB.id]);
    expect(secondLoad).toEqual(firstLoad);
  });

  it("keeps task identity and links when moving into a phase and back to unplanned", async () => {
    const target = await admin.target.create({
      data: {
        tenantId,
        title: `Phase hop target ${RUN}`,
        status: "ACTIVE",
        category: "GOVERNANCE",
        period: "YEAR",
        createdByUserId: userId,
        visibilityScope: VisibilityScope.ORGANISATION,
      },
      select: { id: true },
    });
    const task = await admin.task.create({
      data: {
        tenantId,
        title: `Phase hop task ${RUN}`,
        status: TaskStatus.OPEN,
        contextType: TaskContextType.TARGET,
        contextId: target.id,
        createdByUserId: userId,
        visibilityScope: TaskVisibilityScope.CLUB,
      },
      select: { id: true, contextType: true, contextId: true },
    });
    const sprint = await admin.developmentSprint.create({
      data: {
        tenantId,
        slug: `phase-hop-${RUN}`,
        title: "Hop phase",
        createdByUserId: userId,
      },
      select: { id: true },
    });

    await addTaskToSprint(tenantId, sprint.id, task.id);
    await removeTaskFromSprint(tenantId, sprint.id, task.id);

    const after = await admin.task.findUniqueOrThrow({
      where: { id: task.id },
      select: { id: true, contextType: true, contextId: true },
    });
    expect(after).toEqual({
      id: task.id,
      contextType: task.contextType,
      contextId: task.contextId,
    });

    const activeMembership = await admin.developmentSprintTaskMembership.count({
      where: { tenantId, taskId: task.id, removedAt: null },
    });
    expect(activeMembership).toBe(0);
  });

  it("rolls target progress as 0/1, 1/1, and strategy aggregate 1/2", async () => {
    const strategy = await admin.clubStrategy.findFirstOrThrow({
      where: { tenantId, title: `Strategie ${RUN}` },
      select: { id: true },
    });

    const targetOpen = await admin.target.create({
      data: {
        tenantId,
        title: "Open Ziel",
        status: "ACTIVE",
        category: "GOVERNANCE",
        period: "YEAR",
        createdByUserId: userId,
        visibilityScope: VisibilityScope.ORGANISATION,
      },
      select: { id: true },
    });
    const targetDone = await admin.target.create({
      data: {
        tenantId,
        title: "Done Ziel",
        status: "ACTIVE",
        category: "GOVERNANCE",
        period: "YEAR",
        createdByUserId: userId,
        visibilityScope: VisibilityScope.ORGANISATION,
      },
      select: { id: true },
    });

    await addClubStrategyFocusTarget(actor, userId, targetOpen.id, strategy.id);
    await addClubStrategyFocusTarget(actor, userId, targetDone.id, strategy.id);

    const openTask = await admin.task.create({
      data: {
        tenantId,
        title: "Offen",
        status: TaskStatus.OPEN,
        contextType: TaskContextType.TARGET,
        contextId: targetOpen.id,
        createdByUserId: userId,
        visibilityScope: TaskVisibilityScope.CLUB,
      },
      select: { id: true },
    });
    const doneTask = await admin.task.create({
      data: {
        tenantId,
        title: "Erledigt",
        status: TaskStatus.DONE,
        contextType: TaskContextType.TARGET,
        contextId: targetDone.id,
        createdByUserId: userId,
        visibilityScope: TaskVisibilityScope.CLUB,
      },
      select: { id: true },
    });

    const openRollup = await computeTargetDeliveryProgress(actor, targetOpen.id);
    const doneRollup = await computeTargetDeliveryProgress(actor, targetDone.id);
    expect(openRollup).toMatchObject({ completedCount: 0, totalCount: 1 });
    expect(doneRollup).toMatchObject({ completedCount: 1, totalCount: 1 });

    const strategyRollup = await computeStrategyDeliveryProgress(actor, [targetOpen.id, targetDone.id]);
    expect(strategyRollup).toMatchObject({ completedCount: 1, totalCount: 2 });
    expect(strategyRollup.contributingTaskIds.sort()).toEqual([openTask.id, doneTask.id].sort());

    const targetCompleted = await admin.target.create({
      data: {
        tenantId,
        title: `Completed goal ${RUN}`,
        status: "COMPLETED",
        category: "GOVERNANCE",
        period: "YEAR",
        createdByUserId: userId,
        visibilityScope: VisibilityScope.ORGANISATION,
      },
      select: { id: true },
    });
    const goalRollup = await computeStrategyGoalAchievementProgress(actor, [
      targetOpen.id,
      targetCompleted.id,
    ]);
    expect(goalRollup).toMatchObject({ completedCount: 1, totalCount: 2, percent: 50 });
  });

  it("transitions linked task Offen→In Arbeit→Wartet→Erledigt; only DONE completes; reopen reverses", async () => {
    const taskCtx = await buildTaskServiceContextForActor(userId, tenantId);
    expect(taskCtx).toBeTruthy();

    const target = await admin.target.create({
      data: {
        tenantId,
        title: `Status target ${RUN}`,
        status: "ACTIVE",
        category: "GOVERNANCE",
        period: "YEAR",
        createdByUserId: userId,
        visibilityScope: VisibilityScope.ORGANISATION,
      },
      select: { id: true },
    });

    const task = await admin.task.create({
      data: {
        tenantId,
        title: "Status probe",
        status: TaskStatus.OPEN,
        contextType: TaskContextType.TARGET,
        contextId: target.id,
        createdByUserId: userId,
        visibilityScope: TaskVisibilityScope.CLUB,
      },
      select: { id: true, status: true },
    });

    const sprint = await admin.developmentSprint.create({
      data: {
        tenantId,
        slug: `status-phase-${RUN}`,
        title: "Status Phase",
        createdByUserId: userId,
      },
      select: { id: true },
    });
    await admin.developmentSprintTaskMembership.create({
      data: { tenantId, sprintId: sprint.id, taskId: task.id },
    });

    const steps = [
      TaskStatus.IN_PROGRESS,
      TaskStatus.WAITING,
      TaskStatus.DONE,
    ] as const;

    let currentStatus: TaskStatus = TaskStatus.OPEN;
    for (const step of steps) {
      const updated = await patchVereinsentwicklungTaskStatus(taskCtx!, task.id, step, currentStatus);
      currentStatus = updated.status;
      const rollup = await computeTargetDeliveryProgress(actor, target.id);
      if (step === TaskStatus.DONE) {
        expect(rollup).toMatchObject({ completedCount: 1, totalCount: 1 });
      } else {
        expect(rollup).toMatchObject({ completedCount: 0, totalCount: 1 });
      }
    }

    const boardAfterDone = await loadSprintBoard(taskCtx!, sprint.id);
    expect(boardAfterDone.columns.DONE.some((card) => card.taskId === task.id)).toBe(true);

    await expect(patchVereinsentwicklungTaskStatus(
      taskCtx!, task.id, TaskStatus.OPEN, TaskStatus.DONE,
    )).rejects.toMatchObject({ code: "VALIDATION", message: expect.stringContaining("Begründung") });

    const input = { kind: "Task", id: task.id, reason: "Rückfrage im Vorstand" };
    session.mockResolvedValue({ user: { id: userId, activeTenantId: tenantId, activeMembershipId: membershipId } });
    expect(await reopen({ ...input, reason: "  " })).toBe(false);
    session.mockResolvedValueOnce({ user: { id: userId, activeTenantId: tenantId, activeMembershipId: membershipId, isImpersonating: true } });
    expect(await reopen(input)).toBe(false);
    expect(await computeTargetDeliveryProgress(actor, target.id)).toMatchObject({ completedCount: 1 });

    // A schema-only db push omits custom triggers. In that environment the server
    // action must roll back instead of reporting a successful unjournalled reopen.
    const [schema] = await admin.$queryRaw<Array<{ installed: boolean }>>`
      SELECT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'sce_dev_journal'
        AND tgrelid = '"Task"'::regclass) AS installed`;
    if (!schema.installed) {
      expect(await reopen(input)).toBe(false);
      expect(await admin.task.findUniqueOrThrow({ where: { id: task.id } })).toMatchObject({ status: "DONE" });
      return;
    }
    expect(await reopen(input)).toBe(true);
    expect(await reopen(input)).toBe(false);
    const events = await admin.auditLog.findMany({
      where: { tenantId, entityType: "Task", entityId: task.id, moduleKey: "development.lifecycle", action: "REOPENED" },
      select: { actorUserId: true, beforeJson: true, afterJson: true },
    });
    expect(events).toEqual([{
      actorUserId: userId, beforeJson: expect.objectContaining({ status: "DONE" }),
      afterJson: expect.objectContaining({ status: "OPEN", reason: input.reason }),
    }]);
    expect(await computeTargetDeliveryProgress(actor, target.id)).toMatchObject({ completedCount: 0 });

    const reopened = await admin.task.findUniqueOrThrow({
      where: { id: task.id },
      select: { status: true },
    });
    expect(reopened.status).toBe(TaskStatus.OPEN);
    expect(mapTaskStatusToBoardColumn(reopened.status)).toBe("OPEN");
  });

  it.each(["membership", "workspace", "deny", "actor", "wrong-membership", "missing-membership"])(
    "keeps the task closed and Verlauf unchanged on lost authority (%s)",
    async scenario => {
      const [schema] = await admin.$queryRaw<Array<{ installed: boolean }>>`
        SELECT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'sce_dev_journal'
          AND tgrelid = '"Task"'::regclass) AS installed`;
      if (!schema.installed) return;
      const goal = await admin.target.create({ data: {
        tenantId, title: "Reopen guard", status: "ACTIVE", category: "GOVERNANCE", period: "YEAR",
        createdByUserId: userId, visibilityScope: VisibilityScope.ORGANISATION,
      } });
      const task = await admin.task.create({ data: {
        tenantId, title: "Closed task", contextType: TaskContextType.TARGET, contextId: goal.id,
        status: TaskStatus.DONE, completedAt: new Date(), createdByUserId: userId,
        visibilityScope: TaskVisibilityScope.CLUB,
      } });
      session.mockResolvedValue({ user: {
        id: userId, activeTenantId: tenantId, activeMembershipId: membershipId,
        ...(scenario === "wrong-membership" ? { activeMembershipId: "other-membership" } : {}),
        ...(scenario === "missing-membership" ? { activeMembershipId: null } : {}),
        ...(scenario === "actor" ? { actorUserId: "other-account" } : {}),
      } });
      const load = taskWorkspace.loadTaskWorkspace;
      let changed = false;
      let override: string | undefined;
      const read = vi.spyOn(taskWorkspace, "loadTaskWorkspace").mockImplementationOnce(async (...args) => {
        const result = await load(...args);
        if (scenario === "membership") {
          await admin.tenantMembership.update({ where: { id: membershipId }, data: { isActive: false } });
        } else if (scenario === "workspace") {
          await admin.role.update({ where: { id: vlRoleId }, data: { canAccessVereinsleitung: false } });
        } else if (scenario === "deny") {
          const permission = await admin.permission.findUniqueOrThrow({ where: { key: PERMISSIONS.TASKS_MANAGE } });
          override = (await admin.userPermissionOverride.create({
            data: { userId, tenantId, permissionId: permission.id, effect: "DENY" },
          })).id;
        }
        changed = result.mayReopen === true;
        return result;
      });
      try {
        const reopened = await reopen({ kind: "Task", id: task.id, reason: "Erneute Prüfung" });
        if (["membership", "workspace", "deny"].includes(scenario)) expect(changed).toBe(true);
        expect(reopened).toBe(false);
        expect(await admin.task.findUniqueOrThrow({ where: { id: task.id } })).toMatchObject({
          status: TaskStatus.DONE, completedAt: task.completedAt,
        });
        expect(await admin.auditLog.count({ where: {
          tenantId, entityId: task.id, moduleKey: "development.lifecycle", action: "REOPENED",
        } })).toBe(0);
      } finally {
        read.mockRestore();
        if (override) await admin.userPermissionOverride.delete({ where: { id: override } });
        await admin.tenantMembership.update({ where: { id: membershipId }, data: { isActive: true } });
        await admin.role.update({ where: { id: vlRoleId }, data: { canAccessVereinsleitung: true } });
        session.mockResolvedValue({ user: { id: userId, activeTenantId: tenantId, activeMembershipId: membershipId } });
      }
    },
  );

  it.each(["strategy", "goal", "parent task"])(
    "disables inherited changes and reopening until the %s is reopened", async kind => {
      const [schema] = await admin.$queryRaw<Array<{ installed: boolean }>>`
        SELECT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'sce_dev_journal'
          AND tgrelid = '"Target"'::regclass) AS installed`;
      if (!schema.installed) return;
      session.mockResolvedValue({ user: { id: userId, activeTenantId: tenantId, activeMembershipId: membershipId } });
      const ctx = await buildTaskServiceContextForActor(userId, tenantId);
      if (!ctx) throw Error("Expected manager");
      const goal = await admin.target.create({ data: {
        tenantId, title: "Inherited closure", status: "ACTIVE", category: "GOVERNANCE", period: "YEAR",
        createdByUserId: userId, visibilityScope: VisibilityScope.ORGANISATION,
      } });
      const taskData = {
        tenantId, title: "Local task", contextType: TaskContextType.TARGET, contextId: goal.id,
        visibilityScope: TaskVisibilityScope.CLUB, createdByUserId: userId,
      };
      const parent = kind === "parent task" ? await admin.task.create({ data: taskData }) : null;
      const cancelled = await admin.task.create({ data: {
        ...taskData, parentTaskId: parent?.id, status: TaskStatus.CANCELLED,
      } });
      const done = await admin.task.create({ data: {
        ...taskData, parentTaskId: parent?.id, status: TaskStatus.DONE, completedAt: new Date(),
      } });
      const workspace = (id: string) => taskWorkspace.loadTaskWorkspace(ctx, id, "de-CH", "Europe/Zurich");
      expect((await workspace(cancelled.id)).capabilities.canEditTitle).toBe(true);
      expect((await workspace(done.id)).mayReopen).toBe(true);
      let key = { kind: "Target", id: goal.id };
      if (kind === "strategy") {
        const strategy = await admin.clubStrategy.create({ data: { tenantId, lifecycle: "Aktiv" } });
        await admin.clubStrategyFocusTarget.create({ data: { tenantId, clubStrategyId: strategy.id, targetId: goal.id } });
        await admin.target.update({ where: { id: goal.id }, data: { status: "CANCELLED" } });
        await admin.clubStrategy.update({ where: { id: strategy.id }, data: { lifecycle: "Abgeschlossen" } });
        key = { kind: "ClubStrategy", id: strategy.id };
      } else if (parent) {
        await admin.task.update({ where: { id: parent.id }, data: { status: TaskStatus.DONE, completedAt: new Date() } });
        key = { kind: "Task", id: parent.id };
      } else {
        await admin.target.update({ where: { id: goal.id }, data: { status: "COMPLETED" } });
      }

      const locked = await workspace(cancelled.id);
      expect(locked.ancestorLocked).toBe(true);
      expect(locked.capabilities.readOnly).toBe(true);
      expect(Object.entries(locked.capabilities).filter(([, allowed]) => allowed)).toEqual([["readOnly", true]]);
      expect(locked.task.status).toBe(TaskStatus.CANCELLED);
      expect((await workspace(done.id)).mayReopen).toBe(false);
      expect(await reopen({ kind: "Task", id: done.id, reason: "Noch nicht" })).toBe(false);
      expect(await getTargetById(goal.id, actor)).toMatchObject({ strategyLocked: kind === "strategy" });
      expect(await reopen({ ...key, reason: "Korrektur" })).toBe(true);
      expect((await workspace(cancelled.id)).capabilities.canEditTitle).toBe(true);
      expect((await workspace(done.id)).mayReopen).toBe(true);
      expect(await getTargetById(goal.id, actor)).toMatchObject({ strategyLocked: false });
      expect(await admin.auditLog.count({ where: {
        tenantId, entityId: { in: [cancelled.id, done.id] }, action: "REOPENED",
      } })).toBe(0);
    }, 30000,
  );

  it("rechecks scoped management when reopening an organisation task", async () => {
    const [schema] = await admin.$queryRaw<Array<{ installed: boolean }>>`
      SELECT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'sce_dev_journal'
        AND tgrelid = '"Task"'::regclass) AS installed`;
    if (!schema.installed) return;
    const goal = await admin.target.create({ data: {
      tenantId, title: "Organisation scope", status: "ACTIVE", category: "GOVERNANCE", period: "YEAR",
      createdByUserId: userId, visibilityScope: VisibilityScope.ORGANISATION,
    } });
    const task = await admin.task.create({ data: {
      tenantId, title: "Scoped task", contextType: TaskContextType.TARGET, contextId: goal.id,
      status: TaskStatus.DONE, completedAt: new Date(), createdByUserId: userId,
      visibilityScope: TaskVisibilityScope.ORG_UNIT, orgUnitId: orgA,
    } });
    const grant = () => admin.userRole.create({ data: {
      tenantId, userId, roleId: vlRoleId, orgUnitId: orgA, scopeMode: "THIS_ORG_UNIT",
    } });
    const scoped = await grant();
    session.mockResolvedValue({ user: { id: userId, activeTenantId: tenantId, activeMembershipId: membershipId } });
    const load = taskWorkspace.loadTaskWorkspace;
    let approved = false;
    const read = vi.spyOn(taskWorkspace, "loadTaskWorkspace").mockImplementationOnce(async (...args) => {
      const result = await load(...args);
      approved = result.mayReopen === true;
      await admin.userRole.delete({ where: { id: scoped.id } });
      return result;
    });
    const input = { kind: "Task", id: task.id, reason: "Erneut prüfen" };
    try {
      const result = await reopen(input);
      expect(approved).toBe(true);
      expect(result).toBe(false);
      expect(await admin.task.findUniqueOrThrow({ where: { id: task.id } }))
        .toMatchObject({ status: TaskStatus.DONE, completedAt: task.completedAt });
      expect(await admin.auditLog.count({ where: { tenantId, entityId: task.id, action: "REOPENED" } })).toBe(0);
    } finally {
      read.mockRestore();
      await admin.userRole.deleteMany({ where: { id: scoped.id } });
    }
    const restored = await grant();
    try {
      expect(await reopen(input)).toBe(true);
      expect(await admin.auditLog.findMany({ where: { tenantId, entityId: task.id, action: "REOPENED" } }))
        .toMatchObject([{ actorUserId: userId, afterJson: { reason: input.reason } }]);
    } finally {
      await admin.userRole.delete({ where: { id: restored.id } });
    }
  });

  it("rechecks a restricted goal's audience before reopening and permits a new authorised attempt", async () => {
    const group = await admin.targetGroup.create({ data: {
      tenantId, name: "Archive group", key: "reopen-" + RUN,
      ruleJson: { type: "userIds", value: [userId] },
    } });
    const goal = await admin.target.create({ data: {
      tenantId, title: "Restricted goal", status: "COMPLETED", category: "GOVERNANCE", period: "YEAR",
      visibilityScope: VisibilityScope.RESTRICTED, visibleTargetGroupRefs: [group.id],
    } });
    session.mockResolvedValue({ user: { id: userId, activeTenantId: tenantId, activeMembershipId: membershipId } });
    const guard = visibility.requireTargetAccess;
    let approved = false;
    const read = vi.spyOn(visibility, "requireTargetAccess").mockImplementationOnce(async input => {
      const result = await guard(input);
      approved = result.ok;
      await admin.targetGroup.update({ where: { id: group.id }, data: { status: "ARCHIVED" } });
      return result;
    });
    const input = { kind: "Target", id: goal.id, reason: "Noch offen" };
    try {
      const result = await reopen(input);
      expect(approved).toBe(true);
      expect(result).toBe(false);
      expect(await admin.target.findUniqueOrThrow({ where: { id: goal.id } })).toMatchObject({ status: "COMPLETED" });
    } finally {
      read.mockRestore();
    }
    const [schema] = await admin.$queryRaw<Array<{ installed: boolean }>>`
      SELECT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'sce_dev_journal'
        AND tgrelid = '"Target"'::regclass) AS installed`;
    if (!schema.installed) return;
    await admin.targetGroup.update({ where: { id: group.id }, data: { status: "ACTIVE" } });
    expect(await reopen(input)).toBe(true);
    expect(await admin.auditLog.findMany({ where: { tenantId, entityId: goal.id, action: "REOPENED" } }))
      .toMatchObject([{ actorUserId: userId, afterJson: { reason: input.reason } }]);
  });

  it("preserves a strategy's identity and journals its authorised reopening exactly once", async () => {
    const strategy = await admin.clubStrategy.create({ data: {
      tenantId, title: "Archive strategy", lifecycle: "Abgeschlossen", createdByUserId: userId,
    } });
    session.mockResolvedValue({ user: { id: userId, activeTenantId: tenantId, activeMembershipId: membershipId } });
    const input = { kind: "ClubStrategy", id: strategy.id, reason: "  Neue Vorgaben  " };
    const [schema] = await admin.$queryRaw<Array<{ installed: boolean }>>`
      SELECT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'sce_dev_journal'
        AND tgrelid = '"ClubStrategy"'::regclass) AS installed`;
    expect(await reopen(input)).toBe(schema.installed);
    expect(await reopen(input)).toBe(false);
    if (!schema.installed) return;
    expect(await admin.clubStrategy.findUniqueOrThrow({ where: { id: strategy.id } })).toMatchObject({
      lifecycle: "Aktiv", title: strategy.title, tenantId,
    });
    expect(await admin.auditLog.findMany({ where: { tenantId, entityId: strategy.id, action: "REOPENED" } }))
      .toMatchObject([{ actorUserId: userId, afterJson: { reason: "Neue Vorgaben" } }]);
  });

  it("maps CANCELLED tasks to Abgebrochen board column (not Offen)", async () => {
    const taskCtx = await buildTaskServiceContextForActor(userId, tenantId);
    expect(taskCtx).toBeTruthy();

    const sprint = await admin.developmentSprint.create({
      data: {
        tenantId,
        slug: `cancelled-phase-${RUN}`,
        title: "Cancelled Phase",
        createdByUserId: userId,
      },
      select: { id: true },
    });

    const task = await admin.task.create({
      data: {
        tenantId,
        title: "Cancelled probe",
        status: TaskStatus.CANCELLED,
        contextType: TaskContextType.TARGET,
        contextId: (
          await admin.target.create({
            data: {
              tenantId,
              title: "Cancel Ziel",
              status: "ACTIVE",
              category: "GOVERNANCE",
              period: "YEAR",
              createdByUserId: userId,
            },
            select: { id: true },
          })
        ).id,
        createdByUserId: userId,
        visibilityScope: TaskVisibilityScope.CLUB,
      },
      select: { id: true },
    });

    await admin.developmentSprintTaskMembership.create({
      data: { tenantId, sprintId: sprint.id, taskId: task.id },
    });

    const board = await loadSprintBoard(taskCtx!, sprint.id);
    expect(board.columns.CANCELLED.some((c) => c.taskId === task.id)).toBe(true);
    expect(board.columns.OPEN.some((c) => c.taskId === task.id)).toBe(false);
    expect(mapTaskStatusToBoardColumn(TaskStatus.CANCELLED)).toBe("CANCELLED");
  });

  it("reads stored WAITING after migration and preserves label on workspace reload", async () => {
    const taskCtx = await buildTaskServiceContextForActor(userId, tenantId);
    const target = await admin.target.create({
      data: {
        tenantId,
        title: `Waiting reload ${RUN}`,
        status: "ACTIVE",
        category: "GOVERNANCE",
        period: "YEAR",
        createdByUserId: userId,
        visibilityScope: VisibilityScope.ORGANISATION,
      },
      select: { id: true },
    });

    const task = await admin.task.create({
      data: {
        tenantId,
        title: "Waiting stored",
        status: TaskStatus.WAITING,
        contextType: TaskContextType.TARGET,
        contextId: target.id,
        createdByUserId: userId,
        visibilityScope: TaskVisibilityScope.CLUB,
      },
      select: { id: true },
    });

    const snapshot = await loadVorhabenWorkspace(actor, {});
    const row = snapshot.tasks.find((t) => t.id === task.id);
    expect(row?.status).toBe(TaskStatus.WAITING);
    expect(row?.statusLabel).toBe("Wartet");

    await patchVereinsentwicklungTaskStatus(taskCtx!, task.id, TaskStatus.OPEN, TaskStatus.WAITING);
    const reopened = await loadVorhabenWorkspace(actor, {});
    expect(reopened.tasks.find((t) => t.id === task.id)?.status).toBe(TaskStatus.OPEN);
  });

  it("denies status mutation for read-only tasks view", async () => {
    const viewer = await admin.user.create({
      data: {
        email: `viewer-${RUN}@example.invalid`,
        passwordHash: "unused",
        firstName: "View",
        lastName: "Only",
        tenantId,
      },
      select: { id: true },
    });

    const viewerRole = await admin.role.create({
      data: { tenantId, key: `viewer-${RUN}`, name: "Viewer" },
      select: { id: true },
    });
    await attachPermissionsToRole(admin, viewerRole.id, [
      PERMISSIONS.TASKS_VIEW,
      PERMISSIONS.INITIATIVES_VIEW,
    ]);
    await admin.userRole.create({
      data: { tenantId, userId: viewer.id, roleId: viewerRole.id },
    });

    const task = await admin.task.create({
      data: {
        tenantId,
        title: "Read-only probe",
        status: TaskStatus.OPEN,
        contextType: TaskContextType.TARGET,
        contextId: (
          await admin.target.create({
            data: {
              tenantId,
              title: "RO Ziel",
              status: "ACTIVE",
              category: "GOVERNANCE",
              period: "YEAR",
              createdByUserId: userId,
            },
            select: { id: true },
          })
        ).id,
        createdByUserId: userId,
        visibilityScope: TaskVisibilityScope.CLUB,
      },
      select: { id: true },
    });

    const viewerCtx = await buildTaskServiceContextForActor(viewer.id, tenantId);
    expect(viewerCtx).toBeTruthy();
    await expect(
      patchVereinsentwicklungTaskStatus(viewerCtx!, task.id, TaskStatus.DONE),
    ).rejects.toThrow(/Berechtigung/i);
  });
});