// Disposable DB only. Only the auth session source is stubbed. All permission,
// person, membership, target visibility, audit and delivery queries are real.
import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import type { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createSafeTestPrismaClient } from "@/lib/test/safe-test-prisma";
import { canRunDbMutatingIntegrationTests } from "@/lib/test/safe-test-database";
import { PERMISSIONS as P } from "@/lib/permissions/permissions";

const state = vi.hoisted(() => ({ client: undefined as PrismaClient | undefined, auth: vi.fn() }));
vi.mock("@/lib/db/prisma", () => ({ get prisma() { return state.client; },
  startPreviewPool: () => { throw new Error("No hosted database"); },
  preparePreviewEngine: () => { throw new Error("No hosted database"); },
}));
vi.mock("@/auth", () => ({ auth: state.auth }));

import { PATCH as assignGoal } from "@/app/api/club-development/targets/[id]/owner/route";
import { PUT as editStrategy } from "@/app/api/club-development/club-strategy/route";
import { POST as createStrategy } from "@/app/api/club-development/club-strategies/route";
import { GET as bell } from "@/app/api/notifications/summary/route";
import { PATCH as markRead } from "@/app/api/notifications/[notificationId]/read/route";
import { listNotificationsForUser, markAllNotificationsRead } from "@/lib/notifications/read-service";

const run = canRunDbMutatingIntegrationTests() ? describe : describe.skip;
run("Strategic notifications with live recipient authorization", () => {
  let db: PrismaClient;
  let pool: ReturnType<typeof createSafeTestPrismaClient>["pool"];
  const prefix = "fixture-assignment-" + randomUUID();
  const id = (suffix: string) => prefix + "-" + suffix;
  const tenant = id("club"), other = id("other");
  const sender = id("sender"), reader = id("reader");
  const senderMembership = id("sender-m"), readerMembership = id("reader-m");
  const senderRole = id("sender-role"), readerRole = id("reader-role");
  const person = id("person"), self = id("self"), unlinked = id("unlinked"), foreign = id("foreign");
  const goal = id("goal"), strategy = id("strategy"), otherGoal = id("other-goal");
  let permissionId: string;

  beforeAll(async () => {
    ({ prisma: db, pool } = await createSafeTestPrismaClient());
    state.client = db;
    await db.tenant.createMany({ data: [tenant, other].map(id => ({ id, key: id, name: "Synthetic club" })) });
    await db.user.createMany({ data: [sender, reader].map(id => ({
      id, email: id + "@example.invalid", firstName: "Synthetic", lastName: "User", passwordHash: "!",
    })) });
    await db.tenantMembership.createMany({ data: [
      { id: senderMembership, tenantId: tenant, userId: sender },
      { id: readerMembership, tenantId: tenant, userId: reader },
    ] });
    await db.person.createMany({ data: [
      { id: person, tenantId: tenant, userId: reader, firstName: "Synthetic", lastName: "Reader" },
      { id: self, tenantId: tenant, userId: sender, firstName: "Synthetic", lastName: "Sender" },
      { id: unlinked, tenantId: tenant, email: reader + "@example.invalid", firstName: "Unlinked", lastName: "Person" },
      { id: foreign, tenantId: other, firstName: "Foreign", lastName: "Person" },
    ] });
    const permissions = await Promise.all([P.TARGETS_VIEW, P.TARGETS_MANAGE, P.PEOPLE_VIEW].map(key => db.permission.upsert({
      where: { key }, update: {}, create: { key, name: key, scope: "TENANT", module: key === P.PEOPLE_VIEW ? "PEOPLE" : "TARGETS" },
    })));
    permissionId = permissions[0].id;
    await db.role.createMany({ data: [senderRole, readerRole].map(id => ({
      id, key: id, name: "Synthetic board", scope: "TENANT", tenantId: tenant, canAccessVereinsleitung: true,
    })) });
    await db.rolePermission.createMany({ data: [
      ...permissions.map(p => ({ roleId: senderRole, permissionId: p.id })),
      { roleId: readerRole, permissionId },
    ] });
    await db.userRole.createMany({ data: [
      { userId: sender, tenantId: tenant, roleId: senderRole },
      { userId: reader, tenantId: tenant, roleId: readerRole },
    ] });
    await db.target.createMany({ data: [
      { id: goal, tenantId: tenant, title: "Private goal title", createdByUserId: sender },
      { id: otherGoal, tenantId: other, title: "Foreign goal" },
    ] });
    await db.clubStrategy.create({ data: { id: strategy, tenantId: tenant, title: "Private strategy title", lifecycle: "Aktiv" } });
  }, 120_000);
  afterAll(async () => { await db?.$disconnect(); await pool?.end(); });
  beforeEach(async () => {
    await db.notification.deleteMany({ where: { tenantId: tenant } });
    await db.userNotificationPreference.deleteMany({ where: { tenantId: tenant } });
    await db.target.update({ where: { id: goal }, data: {
      status: "ACTIVE", responsiblePersonId: null, visibilityScope: "ORGANISATION", visibleUserRefs: [],
      visibleRoleRefs: [], visibleOrgUnitRefs: [], visibleTargetGroupRefs: [],
    } });
    await db.clubStrategy.update({ where: { id: strategy }, data: { lifecycle: "Aktiv", responsiblePersonId: null, responsibleLabel: null } });
    await db.role.update({ where: { id: readerRole }, data: { canAccessVereinsleitung: true } });
    await db.rolePermission.upsert({ where: { roleId_permissionId: { roleId: readerRole, permissionId } },
      create: { roleId: readerRole, permissionId }, update: {} });
    await db.tenantMembership.update({ where: { id: readerMembership }, data: { isActive: true } });
    await db.person.update({ where: { id: person }, data: { isActive: true } });
    for (const i of [1, 2]) await db.notification.create({ data: {
      tenantId: tenant, recipientUserId: reader, type: "TASK_ASSIGNED", category: "TASK",
      title: "Existing", body: "Existing", href: "/dashboard", deduplicationKey: id("existing-" + i),
      deliveries: { create: { tenantId: tenant, channel: "IN_APP", status: "SENT" } },
    } });
  });
  function session(userId = sender) {
    state.auth.mockResolvedValue({ user: {
      id: userId, activeTenantId: tenant, activeMembershipId: userId === sender ? senderMembership : readerMembership,
      // Deliberately stale hints. Reads authorise from stored live permissions.
      roleKeys: [senderRole, readerRole], permissionKeys: [P.TARGETS_VIEW, P.TARGETS_MANAGE],
    } });
  }
  const request = (method: string, body: unknown) => new NextRequest("https://example.invalid/api/fixture", {
    method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  const assign = (personId: string | null, previousId: string | null = null) => {
    session();
    return assignGoal(request("PATCH", { personId, previousId }), { params: Promise.resolve({ id: goal }) });
  };
  const edit = (responsiblePersonId: string | null) => {
    session();
    return editStrategy(request("PUT", { clubStrategyId: strategy, responsiblePersonId }));
  };
  const badge = async (view = "badge") => {
    session(reader);
    const response = await bell(new Request("https://example.invalid/api/notifications/summary?view=" + view + "&tenantId=" + other));
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    return await response.json() as { unreadCount: number; latest: { id: string; href: string; entityId: string }[] };
  };
  const notices = () => db.notification.findMany({ where: { tenantId: tenant, type: { in: ["TARGET_ASSIGNED", "STRATEGY_ASSIGNED"] } }, include: { deliveries: true } });
  const inbox = () => listNotificationsForUser({ tenantId: tenant, userId: reader, filter: "ALL", page: 1 });
  const read = (notice: string) => {
    session(reader);
    return markRead(request("PATCH", { read: true }), { params: Promise.resolve({ notificationId: notice }) });
  };

  it("dispatches in-app goal and strategy updates, preserves 2→3→4 count and suppresses repeat actions", async () => {
    expect((await badge()).unreadCount).toBe(2);
    expect((await assign(person)).status).toBe(200);
    expect((await badge()).unreadCount).toBe(3);
    expect((await edit(person)).status).toBe(200);
    expect((await badge()).unreadCount).toBe(4);
    expect((await edit(person)).status).toBe(200);
    expect((await assign(person, person)).status).toBe(200);
    const rows = await notices();
    expect(rows).toHaveLength(2);
    expect(rows.map(row => row.entityId)).toEqual(expect.arrayContaining([goal, strategy]));
    for (const row of rows) expect(row.deliveries.map(d => d.channel + ":" + d.status).sort()).toEqual(["EMAIL:SKIPPED", "IN_APP:SENT", "PUSH:SKIPPED"]);
    expect(JSON.stringify(rows)).not.toContain("Private ");
    expect((await badge("full")).latest.map(x => x.href)).toEqual(expect.arrayContaining([
      "/vereinsleitung/targets/" + goal, "/vereinsleitung/club-entwicklung?strategyId=" + strategy,
    ]));
    expect(await db.auditLog.count({ where: { tenantId: tenant, entityId: goal, action: "GOAL_ASSIGNED" } })).toBe(1);
    expect((await read(rows[0].id)).status).toBe(200);
    expect((await badge()).unreadCount).toBe(3);
  }, 20_000);

  it("notifies on initial strategy creation through the actual create route", async () => {
    session();
    const res = await createStrategy(request("POST", { title: "New strategy", scopeClubWide: true, responsibleUserId: reader }));
    expect(res.status).toBe(201);
    const { id: newStrategy } = await res.json();
    const rows = await notices();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ type: "STRATEGY_ASSIGNED", assignmentStrategyId: newStrategy, entityId: newStrategy });
    expect((await badge()).unreadCount).toBe(3);
    const history = await db.auditLog.findMany({ where: { tenantId: tenant, entityId: newStrategy, entityType: "ClubStrategy", actorUserId: sender } });
    expect(history.filter(r => r.moduleKey === "targets" && r.action === "CREATE")).toHaveLength(1);
    expect(history.filter(r => r.moduleKey === "development.lifecycle" && r.action === "INSERT")).toHaveLength(1);
  }, 20_000);

  it("removes inaccessible items from count, centre, latest and mark operations without deleting history", async () => {
    expect((await assign(person)).status).toBe(200);
    expect((await edit(person)).status).toBe(200);
    const rows = await notices();
    await db.rolePermission.delete({ where: { roleId_permissionId: { roleId: readerRole, permissionId } } });
    expect((await badge()).unreadCount).toBe(2);
    expect((await badge("full")).latest).toHaveLength(2);
    expect((await inbox()).totalCount).toBe(2);
    expect((await read(rows[0].id)).status).toBe(404);
    expect(await markAllNotificationsRead(tenant, reader)).toBe(2);
    expect(await notices()).toHaveLength(2);
    expect((await notices()).every(row => row.readAt === null)).toBe(true);
    await db.rolePermission.create({ data: { roleId: readerRole, permissionId } });
    expect((await badge()).unreadCount).toBe(2);
    await db.role.update({ where: { id: readerRole }, data: { canAccessVereinsleitung: false } });
    expect((await badge()).unreadCount).toBe(0);
  }, 20_000);

  it("implements current goal visibility before count and pagination, including explicit private users", async () => {
    expect((await assign(person)).status).toBe(200);
    await db.target.update({ where: { id: goal }, data: { visibilityScope: "PRIVATE", visibleRoleRefs: [readerRole] } });
    expect((await badge()).unreadCount).toBe(2);
    await db.target.update({ where: { id: goal }, data: { visibleUserRefs: [reader] } });
    expect((await badge()).unreadCount).toBe(3);
    await db.target.update({ where: { id: goal }, data: { visibilityScope: "RESTRICTED", visibleUserRefs: [], visibleRoleRefs: [readerRole] } });
    expect((await badge()).unreadCount).toBe(3);
    await db.target.update({ where: { id: goal }, data: { visibleRoleRefs: ["different"] } });
    expect((await badge()).unreadCount).toBe(2);
    const hiddenGoal = await db.target.create({ data: { tenantId: tenant, title: "Hidden", visibilityScope: "PRIVATE" } });
    await db.notification.createMany({ data: Array.from({ length: 25 }, (_, idx) => ({
      tenantId: tenant, recipientUserId: reader, type: "TARGET_ASSIGNED", category: "TASK", entityType: "TARGET",
      entityId: hiddenGoal.id, assignmentTargetId: hiddenGoal.id, title: "Hidden", body: "Hidden", href: "/dashboard",
      deduplicationKey: id("hidden-" + idx), createdAt: new Date(Date.now()+idx+1000),
    })) });
    const hidden = await db.notification.findMany({ where: { tenantId: tenant, assignmentTargetId: hiddenGoal.id } });
    await db.notificationDelivery.createMany({ data: hidden.map(row => ({ tenantId: tenant, notificationId: row.id, channel: "IN_APP", status: "SENT" })) });
    expect((await inbox()).items).toHaveLength(2);
    await db.target.delete({ where: { id: hiddenGoal.id } });
    expect(await db.notification.count({ where: { tenantId: tenant, entityId: hiddenGoal.id, assignmentTargetId: null } })).toBe(25);
  }, 20_000);

  it("hides an erroneous foreign record relation and retains its delivery history", async () => {
    const row = await db.notification.create({ data: { tenantId: tenant, recipientUserId: reader, type: "TARGET_ASSIGNED",
      category: "TASK", entityType: "TARGET", entityId: otherGoal, assignmentTargetId: otherGoal, title: "Foreign", body: "Foreign",
      href: "/dashboard", deduplicationKey: id("foreign-notice"), deliveries: { create: { tenantId: tenant, channel: "IN_APP", status: "SENT" } },
    } });
    expect((await badge()).unreadCount).toBe(2);
    expect((await read(row.id)).status).toBe(404);
    expect((await inbox()).items).toHaveLength(2);
  });

  it("does not deliver to an unlinked or self-owned strategy, a denied recipient or an opted-out member", async () => {
    expect((await edit(unlinked)).status).toBe(200);
    expect((await edit(self)).status).toBe(200);
    expect(await notices()).toHaveLength(0);
    expect((await edit(foreign)).status).toBe(404);
    await db.role.update({ where: { id: readerRole }, data: { canAccessVereinsleitung: false } });
    expect((await edit(person)).status).toBe(200);
    expect(await notices()).toHaveLength(0);
    await db.role.update({ where: { id: readerRole }, data: { canAccessVereinsleitung: true } });
    await db.userNotificationPreference.create({ data: { tenantId: tenant, userId: reader, notificationType: "STRATEGY_ASSIGNED",
      inAppEnabled: false, emailEnabled: true, pushEnabled: true } });
    expect((await edit(null)).status).toBe(200);
    expect((await edit(person)).status).toBe(200);
    expect(await notices()).toHaveLength(0);
  }, 20_000);

  it("does not change a completed strategy owner, and rolls back an atomic failed delivery", async () => {
    await db.clubStrategy.update({ where: { id: strategy }, data: { lifecycle: "Abgeschlossen" } });
    expect((await edit(person)).status).toBe(409);
    expect(await notices()).toHaveLength(0);
    await db.$transaction(async tx => {
      await tx.$queryRaw`SELECT set_config('sce.actor',${sender},true), set_config('sce.reopen',${"ClubStrategy:" + strategy},true), set_config('sce.reason','Synthetic reopen',true)`;
      await tx.clubStrategy.update({ where: { id: strategy }, data: { lifecycle: "Aktiv" } });
    });
    const priorEvents = await db.auditLog.count({ where: { tenantId: tenant, entityId: strategy } });
    expect(await db.auditLog.count({ where: { tenantId: tenant, entityId: strategy, actorUserId: sender, action: "REOPENED" } })).toBe(1);
    await db.$executeRawUnsafe('ALTER TABLE "NotificationDelivery" ADD CONSTRAINT "fixture_strategic_failure" CHECK (channel <> \'PUSH\') NOT VALID');
    try {
      expect((await edit(person)).status).toBe(500);
      expect((await db.clubStrategy.findUniqueOrThrow({ where: { id: strategy } })).responsiblePersonId).toBeNull();
      expect(await db.auditLog.count({ where: { tenantId: tenant, entityId: strategy } })).toBe(priorEvents);
      expect(await notices()).toHaveLength(0);
    } finally { await db.$executeRawUnsafe('ALTER TABLE "NotificationDelivery" DROP CONSTRAINT "fixture_strategic_failure"'); }
  }, 20_000);

  it("records ordinary and strategic badge timings in a warmed disposable fixture", async () => {
    const timings: Record<string, number[]> = { ordinary: [], strategic: [] };
    for (let i=0;i<14;i++) { const start=performance.now(); await badge(); if(i>=4) timings.ordinary.push(performance.now()-start); }
    expect((await assign(person)).status).toBe(200);
    for (let i=0;i<14;i++) { const start=performance.now(); await badge(); if(i>=4) timings.strategic.push(performance.now()-start); }
    for (const [kind, values] of Object.entries(timings)) {
      values.sort((a,b)=>a-b); console.info("SYNTHETIC BADGE",kind,"n",values.length,"median",values[Math.floor(values.length/2)].toFixed(2),"max",values.at(-1)?.toFixed(2));
    }
    expect((await badge()).unreadCount).toBe(3);
  }, 20_000);
});
