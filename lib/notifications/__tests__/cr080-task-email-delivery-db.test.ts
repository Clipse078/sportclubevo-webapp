import { afterAll, beforeAll, expect, it, vi } from "vitest";
import type { Notification, PrismaClient } from "@prisma/client";
import { accessMigratedDatabase } from "../../../scripts/stage/access-memory.mjs";
import { PERMISSIONS } from "@/lib/permissions/permissions";
const holder = vi.hoisted(() => ({ db: null as PrismaClient | null, send: vi.fn(async () => ({ providerMessageId: "synthetic-provider", from: "fixture.invalid" })) }));
vi.mock("@/lib/db/prisma", () => ({ get prisma() {
  if (!holder.db) throw new Error("Disposable database not ready");
  return holder.db;
} }));
vi.mock("@/auth", () => ({ auth: vi.fn() }));
vi.mock("../internal-href", () => ({ buildNotificationAbsoluteHref: (href: string) => "https://fixture.invalid" + href }));
vi.mock("../email/notification-email-provider", () => ({ getNotificationEmailProvider: () => ({ send: holder.send }), NotificationEmailProviderError: class extends Error { code = "FIXTURE_FAILURE"; } }));
import { processPendingNotificationDeliveries } from "../delivery-processor";
import { taskEmailDeliveryBlockReason, taskEmailPreview } from "../task-email-delivery";
import { buildTaskAssignedDedupKey, buildTaskCommentDedupKey, buildTaskMentionDedupKey, buildTaskDueSoonDedupKey } from "../deduplication";
let fixture: Awaited<ReturnType<typeof accessMigratedDatabase>>;
const foreignTenant = "email-beta";
const tenantId = "email-alpha", userId = "email-reader", actor = "email-actor", taskId = "email-task";
const assignedAt = new Date("2026-12-30T10:00:00.000Z");
const now = new Date("2026-12-30T12:00:00.000Z");
const dueAt = new Date("2026-12-31T12:00:00.000Z");
const event = {taskId, recipientUserId:userId};
const notices: Record<string,Notification> = {};
beforeAll(async () => {
  fixture = await accessMigratedDatabase();
  const db = fixture.db;
  holder.db = db;
  await db.tenant.createMany({data:[tenantId,foreignTenant].map(id=>({id,key:id,name:"Synthetic"}))});
  await db.user.createMany({data:[userId,actor].map(id=>({id,email:id+"@fixture.invalid",firstName:"Synthetic",lastName:"User",passwordHash:"not-a-login"}))});
  await db.tenantMembership.create({data:{tenantId,userId}});
  const permission=await db.permission.upsert({where:{key:PERMISSIONS.TASKS_VIEW},update:{},create:{key:PERMISSIONS.TASKS_VIEW,name:"Task view",module:"TASKS",scope:"TENANT"}});
  const role=await db.role.create({data:{key:"email-role",name:"Task reader",scope:"TENANT",tenantId}});
  await db.rolePermission.create({data:{roleId:role.id,permissionId:permission.id}});
  await db.userRole.create({data:{tenantId,userId,roleId:role.id}});
  await db.task.create({data:{id:taskId,tenantId,title:"Sensitive title",visibilityScope:"ASSIGNEES_ONLY",dueAt}});
  await db.taskAssignee.create({data:{tenantId,userId,taskId,assignedAt}});
  // A grant preserves record visibility after unassignment; obsolete queued
  // assignment mail still must stop.
  await db.taskAccessGrant.create({data:{tenantId,taskId,userId,subjectType:"USER"}});
  await db.taskFollower.create({data:{tenantId,taskId,userId}});
  await db.taskComment.create({data:{id:"email-comment",tenantId,taskId,authorUserId:actor,body:"Sensitive excerpt"}});
  await db.taskCommentMention.create({data:{tenantId,commentId:"email-comment",userId}});
  for(const [id,type,deduplicationKey] of [
    ["assignment","TASK_ASSIGNED",buildTaskAssignedDedupKey({...event,assignedAtMs:assignedAt.getTime()})],
    ["followed","TASK_COMMENT",buildTaskCommentDedupKey({commentId:"email-comment",recipientUserId:userId})],
    ["mention","TASK_MENTION",buildTaskMentionDedupKey({commentId:"email-comment",recipientUserId:userId})],
    ["due","TASK_DUE_SOON",buildTaskDueSoonDedupKey({...event,dueAtIso:dueAt.toISOString()})],
  ] as const){
    notices[id]=await db.notification.create({data:{id,tenantId,recipientUserId:userId,type,category:"TASK",entityType:"TASK",entityId:taskId,taskNoticeTaskId:taskId,title:"Sensitive title",body:"Sensitive excerpt",href:"/dashboard",deduplicationKey}});
  }
},120_000);
afterAll(async()=>{if(fixture)await fixture.close();});
it("allows only current source events and suppresses private obsolete queued mail",async()=>{
  const db=fixture.db;
  for(const id of ["assignment","followed","mention","due"]) expect(await taskEmailDeliveryBlockReason(notices[id],now)).toBeNull();
  expect(await taskEmailDeliveryBlockReason(notices.assignment,now,"old-address@fixture.invalid")).toBe("TASK_ACCESS_REVOKED");
  await db.notification.update({where:{id:"assignment"},data:{readAt:now}});
  expect(await taskEmailDeliveryBlockReason(notices.assignment,now)).toBe("TASK_ALREADY_READ");
  await db.notificationDelivery.createMany({data:["assignment","followed"].map(notificationId=>({tenantId,notificationId,channel:"EMAIL" as const,status:"PENDING" as const,createdAt:notificationId==="assignment"?new Date(now.getTime()-31*60_000):now}))});
  const freshTaskId="email-fresh-task";
  await db.task.create({data:{id:freshTaskId,tenantId,title:"Sensitive fresh title",visibilityScope:"ASSIGNEES_ONLY"}});
  await db.taskAssignee.create({data:{tenantId,userId,taskId:freshTaskId,assignedAt:now}});
  const fresh=await db.notification.create({data:{id:"email-fresh",tenantId,recipientUserId:userId,type:"TASK_ASSIGNED",category:"TASK",entityType:"TASK",entityId:freshTaskId,taskNoticeTaskId:freshTaskId,title:"Sensitive fresh title",body:"Sensitive fresh body",href:"/dashboard",deduplicationKey:buildTaskAssignedDedupKey({taskId:freshTaskId,recipientUserId:userId,assignedAtMs:now.getTime()})}});
  await db.notificationDelivery.createMany({data:[{tenantId,notificationId:fresh.id,channel:"IN_APP",status:"SENT",createdAt:now,deliveredAt:now},{tenantId,notificationId:fresh.id,channel:"EMAIL",status:"PENDING",createdAt:new Date(now.getTime()-20*60_000)}]});
  await db.notificationDelivery.create({data:{tenantId:foreignTenant,notificationId:"mention",channel:"EMAIL",status:"PENDING"}});
  const result=await processPendingNotificationDeliveries(3,now);
  expect(result).toMatchObject({claimed:3,sent:1,skipped:2,failed:0});
  expect((await db.notificationDelivery.findFirstOrThrow({where:{notificationId:"mention",channel:"EMAIL"}})).failureCode).toBe("TASK_ACCESS_REVOKED");
  expect(holder.send).toHaveBeenCalledTimes(1);
  expect(holder.send).toHaveBeenCalledWith(expect.objectContaining({subject:"Neuer Aufgabenkommentar",body:"Öffne SportClubEvo, um die Benachrichtigung sicher anzusehen.",deadlineLabel:null}));
  expect(JSON.stringify(holder.send.mock.calls)).not.toContain("Sensitive");
  expect((await db.notificationDelivery.findFirstOrThrow({where:{notificationId:"assignment",channel:"EMAIL"}})).failureCode).toBe("TASK_ALREADY_READ");
  const freshDelivery=await db.notificationDelivery.findFirstOrThrow({where:{notificationId:fresh.id,channel:"EMAIL"}});
  expect(freshDelivery).toMatchObject({status:"PENDING",attemptCount:0});
  expect((await db.notificationDelivery.findFirstOrThrow({where:{notificationId:fresh.id,channel:"IN_APP"}})).status).toBe("SENT");
  await db.task.update({where:{id:freshTaskId},data:{status:"DONE"}});
  expect(await taskEmailDeliveryBlockReason(fresh,now)).toBe("TASK_EVENT_OBSOLETE");
  await db.task.update({where:{id:freshTaskId},data:{status:"OPEN"}});
  expect(await processPendingNotificationDeliveries(3,new Date(now.getTime()+10*60_000-1))).toMatchObject({claimed:0,sent:0});
  expect(await processPendingNotificationDeliveries(3,new Date(now.getTime()+10*60_000))).toMatchObject({claimed:1,sent:1});
  expect(holder.send).toHaveBeenCalledTimes(2);
  expect(JSON.stringify(holder.send.mock.calls)).not.toContain("Sensitive");
  await db.notification.update({where:{id:"assignment"},data:{readAt:null}});
  await db.userNotificationPreference.create({data:{tenantId,userId,notificationType:"TASK_ASSIGNED",inAppEnabled:true,emailEnabled:false}});
  expect(await taskEmailDeliveryBlockReason(notices.assignment,now)).toBe("TASK_EMAIL_DISABLED");
  await db.userNotificationPreference.deleteMany({where:{tenantId,userId,notificationType:"TASK_ASSIGNED"}});
  await db.taskAssignee.deleteMany({where:{tenantId,userId,taskId}});
  expect(await taskEmailDeliveryBlockReason(notices.assignment,now)).toBe("TASK_EVENT_OBSOLETE");
  await db.taskAssignee.create({data:{tenantId,userId,taskId,assignedAt:now}});
  expect(await taskEmailDeliveryBlockReason(notices.assignment,now)).toBe("TASK_EVENT_OBSOLETE");
  await db.task.update({where:{id:taskId},data:{dueAt:new Date("2027-01-01T12:00:00Z")}});
  expect(await taskEmailDeliveryBlockReason(notices.due,now)).toBe("TASK_EVENT_OBSOLETE");
  await db.taskFollower.deleteMany({where:{tenantId,userId,taskId}});
  expect(await taskEmailDeliveryBlockReason(notices.followed,now)).toBe("TASK_EVENT_OBSOLETE");
  expect(await taskEmailDeliveryBlockReason(notices.mention,now)).toBeNull();
  await db.taskCommentMention.deleteMany({where:{tenantId,userId,commentId:"email-comment"}});
  expect(await taskEmailDeliveryBlockReason(notices.mention,now)).toBe("TASK_EVENT_OBSOLETE");
  await db.taskCommentMention.create({data:{tenantId,userId,commentId:"email-comment"}});
  await db.taskComment.update({where:{id:"email-comment"},data:{deletedAt:now}});
  expect(await taskEmailDeliveryBlockReason(notices.mention,now)).toBe("TASK_EVENT_OBSOLETE");
  await db.userRole.deleteMany({where:{tenantId,userId}});
  expect(await taskEmailDeliveryBlockReason(notices.mention,now)).toBe("TASK_ACCESS_REVOKED");
  await db.tenantMembership.updateMany({where:{tenantId,userId},data:{isActive:false}});
  expect(await taskEmailDeliveryBlockReason(notices.followed,now)).toBe("TASK_ACCESS_REVOKED");
  expect(taskEmailPreview("TASK_COMMENT")).toEqual({title:"Neuer Aufgabenkommentar",body:"Öffne SportClubEvo, um die Benachrichtigung sicher anzusehen."});
},30_000);
