import { afterAll, beforeAll, expect, it, vi } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { accessMigratedDatabase } from "../../../scripts/stage/access-memory.mjs";
import { PERMISSIONS } from "@/lib/permissions/permissions";
const holder = vi.hoisted(() => ({ db: null as PrismaClient | null, send: vi.fn(async () => ({ providerMessageId: "synthetic-provider", from: "fixture.invalid" })) }));
vi.mock("@/lib/db/prisma", () => ({ get prisma() { if (!holder.db) throw new Error("Database not initialized"); return holder.db; } }));
vi.mock("@/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/dashboard/read-model/invalidate-audience", () => ({ notifyPersonalDashboardForPersonIds: vi.fn() }));
vi.mock("../internal-href", () => ({ buildNotificationAbsoluteHref: (href: string) => "https://fixture.invalid" + href }));
vi.mock("../email/notification-email-provider", () => ({ getNotificationEmailProvider: () => ({ send: holder.send }), NotificationEmailProviderError: class extends Error { code = "FIXTURE_FAILURE"; } }));
import { emitRequirementChangedNotifications } from "../requirement-producer";
import { updateRequirementDraft } from "@/lib/requirements/requirement-service";
import { getNotificationHeaderSummary, listNotificationsForUser, markNotificationRead, setNotificationSnooze } from "../read-service";
import { processPendingNotificationDeliveries } from "../delivery-processor";
import { requirementPersonalExecutionHref } from "../deduplication";
let fixture: Awaited<ReturnType<typeof accessMigratedDatabase>>;
const tenantId = "req-alpha", foreign = "req-beta", requirementId = "req-active";
const self = "req-self", guardian = "req-guardian", manager = "req-manager", removed = "req-removed", foreignUser = "req-foreign";
const ctx = { tenantId, userId: manager, permissionKeys: [PERMISSIONS.REQUIREMENTS_MANAGE] };
const noticeWhere = { tenantId, type: "REQUIREMENT_CHANGED" as const };
beforeAll(async () => {
  fixture = await accessMigratedDatabase(); holder.db = fixture.db;
  const db = fixture.db;
  await db.tenant.createMany({ data: [tenantId, foreign].map(id => ({ id, key: id, name: "Synthetic" })) });
  for (const id of [self, guardian, manager, removed, foreignUser]) {
    await db.user.create({ data: { id, email: id + "@fixture.invalid", firstName: "Synthetic", lastName: "Member", passwordHash: "not-a-login" } });
    const tenant = id === foreignUser ? foreign : tenantId;
    await db.tenantMembership.create({ data: { tenantId: tenant, userId: id } });
    await db.person.create({ data: { id: id + "-person", tenantId: tenant, userId: id, firstName: "Synthetic", lastName: "Person", dateOfBirth: new Date("2014-01-01") } });
  }
  await db.guardianRelationship.create({ data: { tenantId, childPersonId: self + "-person", guardianPersonId: guardian + "-person" } });
  await db.requirement.createMany({ data: [
    { id: requirementId, tenantId, title: "Private original", status: "ACTIVE", createdByUserId: manager },
    { id: "req-draft", tenantId, title: "Draft", createdByUserId: manager },
    { id: "req-foreign-record", tenantId: foreign, title: "Other club", status: "ACTIVE" },
  ] });
  await db.requirementRecipient.createMany({ data: [
    { id: "req-self-recipient", tenantId, requirementId, subjectPersonId: self + "-person", resolutionStatus: "RESOLVED" },
    { id: "req-manager-recipient", tenantId, requirementId, subjectPersonId: manager + "-person" },
    { id: "req-removed-recipient", tenantId, requirementId, subjectPersonId: removed + "-person", removedAt: new Date() },
    { id: "req-foreign-recipient", tenantId: foreign, requirementId: "req-foreign-record", subjectPersonId: foreignUser + "-person" },
  ] });
}, 120_000);
afterAll(async () => { if (fixture) await fixture.close(); });
it("emits only material active changes and enforces live recipient scope in inbox and queued email", async () => {
  const db = fixture.db;
  await updateRequirementDraft(ctx, "req-draft", { title: "Draft updated" });
  await updateRequirementDraft(ctx, requirementId, { title: " Private original " });
  await updateRequirementDraft(ctx, requirementId, { reminder1At: new Date("2027-01-01") });
  expect(await db.notification.count({ where: noticeWhere })).toBe(0);
  await expect(updateRequirementDraft({ ...ctx, permissionKeys: [] }, requirementId, { title: "Unauthorized" })).rejects.toThrow();
  await updateRequirementDraft(ctx, requirementId, { title: "Private revised", dueAt: new Date("2027-01-02") });
  const rows = await db.notification.findMany({ where: noticeWhere, orderBy: { recipientUserId: "asc" } });
  expect(rows.map(row => row.recipientUserId)).toEqual([guardian, self]);
  expect(rows.every(row => row.requirementNoticeRecipientId === "req-self-recipient" && !row.body.includes("Private"))).toBe(true);
  expect((await db.requirementRecipient.findUniqueOrThrow({ where: { id: "req-self-recipient" } })).resolutionStatus).toBe("RESOLVED");
  const guardianRow = rows.find(row => row.recipientUserId === guardian)!;
  const selfRow = rows.find(row => row.recipientUserId === self)!;
  expect((await getNotificationHeaderSummary(tenantId, guardian)).unreadCount).toBe(1);
  const visible = await listNotificationsForUser({ tenantId, userId: guardian, filter: "ALL", page: 1 });
  expect(visible.items[0]).toMatchObject({ href: requirementPersonalExecutionHref("req-self-recipient"), title: "Anforderung aktualisiert" });
  await updateRequirementDraft(ctx, requirementId, { title: "Private revised", dueAt: new Date("2027-01-02") });
  expect(await db.notification.count({ where: noticeWhere })).toBe(2);
  await db.guardianRelationship.deleteMany({ where: { tenantId, guardianPersonId: guardian + "-person" } });
  expect((await getNotificationHeaderSummary(tenantId, guardian)).unreadCount).toBe(0);
  expect((await listNotificationsForUser({ tenantId, userId: guardian, filter: "ALL", page: 1 })).totalCount).toBe(0);
  await expect(markNotificationRead(tenantId, guardian, guardianRow.id, true)).rejects.toThrow();
  await expect(setNotificationSnooze(tenantId, guardian, guardianRow.id, "hour")).rejects.toThrow();
  await expect(markNotificationRead(tenantId, self, guardianRow.id, true)).rejects.toThrow();
  expect(await processPendingNotificationDeliveries()).toMatchObject({ sent: 1, skipped: 1, failed: 0 });
  expect(holder.send).toHaveBeenCalledTimes(1);
  expect(holder.send).toHaveBeenCalledWith(expect.objectContaining({ to: self+"@fixture.invalid", subject:"Anforderung aktualisiert", ctaUrl:"https://fixture.invalid"+requirementPersonalExecutionHref("req-self-recipient") }));
  expect(JSON.stringify(holder.send.mock.calls)).not.toContain("Private");
  expect((await db.notificationDelivery.findFirstOrThrow({ where: { notificationId: guardianRow.id, channel: "EMAIL" } })).status).toBe("SKIPPED");
  await db.requirementRecipient.update({ where: { id: "req-self-recipient" }, data: { removedAt: new Date() } });
  expect((await getNotificationHeaderSummary(tenantId, self)).unreadCount).toBe(0);
  await expect(markNotificationRead(tenantId, self, selfRow.id, true)).rejects.toThrow();
  await db.notification.update({ where: { id: selfRow.id }, data: { requirementNoticeRecipientId: "req-foreign-recipient" } });
  expect((await getNotificationHeaderSummary(tenantId, self)).unreadCount).toBe(0);
  await updateRequirementDraft(ctx, requirementId, { description: "Private changed again" });
  expect(await db.notification.count({ where: noticeWhere })).toBe(2);
}, 120_000);

it("batches large audiences and deduplicates a replay without creating duplicate deliveries", async () => {
  const db = fixture.db;
  const ids = Array.from({ length: 205 }, (_, i) => "req-scale-" + i);
  await db.requirement.create({ data: { id: "req-scale", tenantId, title: "Synthetic scale", status: "ACTIVE" } });
  await db.person.createMany({ data: ids.map(id => ({ id, tenantId, firstName: "Synthetic", lastName: "Scale", dateOfBirth: new Date("2014-01-01") })) });
  await db.guardianRelationship.createMany({ data: ids.map(id => ({ tenantId, childPersonId: id, guardianPersonId: guardian + "-person" })) });
  await db.requirementRecipient.createMany({ data: ids.map(id => ({ id: id+"-recipient", tenantId, requirementId: "req-scale", subjectPersonId: id })) });
  const event = { tenantId, requirementId: "req-scale", actorUserId: manager, changeToken: "synthetic-replay" };
  await db.$transaction(tx => emitRequirementChangedNotifications(tx, event), { timeout: 30_000 });
  await db.$transaction(tx => emitRequirementChangedNotifications(tx, event), { timeout: 30_000 });
  expect(await db.notification.count({ where: { ...noticeWhere, entityId: "req-scale", recipientUserId: guardian } })).toBe(205);
  expect(await db.notificationDelivery.count({ where: { tenantId, notification: { entityId: "req-scale" } } })).toBe(205*3);
},120_000);
