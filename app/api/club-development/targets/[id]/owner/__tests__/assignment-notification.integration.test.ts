// The real Prisma mutation and notification delivery use only a disposable local DB.
import { randomUUID } from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createSafeTestPrismaClient } from "@/lib/test/safe-test-prisma";
import { canRunDbMutatingIntegrationTests } from "@/lib/test/safe-test-database";

const state = vi.hoisted(() => ({
  client: undefined as PrismaClient | undefined,
  access: vi.fn(), guard: vi.fn(), auth: vi.fn(), reader: vi.fn(),
}));
vi.mock("@/lib/db/prisma", () => ({ get prisma() { return state.client; } }));
vi.mock("@/lib/permissions/require-strategic-api-context", () => ({ requireStrategicApiContext: state.access, resolveLiveTenantActor: state.reader }));
vi.mock("@/lib/visibility/visibility-guards", () => ({ requireTargetAccess: state.guard }));
vi.mock("@/lib/visibility/get-actor-context", () => ({ getActorContext: async (user: { id: string }, tenantId: string) => ({userId: user.id, tenantId}) }));
vi.mock("@/auth", () => ({ auth: state.auth }));

import { PATCH as assign } from "../route";
import { PATCH as summary } from "@/app/api/targets/[id]/route";
import { GET as bell } from "@/app/api/notifications/summary/route";
import { PATCH as markRead } from "@/app/api/notifications/[notificationId]/read/route";

const run = canRunDbMutatingIntegrationTests() ? describe : describe.skip;
run("Goal assignment → notification → header badge", () => {
  let db: PrismaClient;
  let pool: ReturnType<typeof createSafeTestPrismaClient>["pool"];
  const prefix = "synthetic-notice-" + randomUUID();
  const id = (suffix: string) => prefix+"-"+suffix;
  const tenantId = id("club"), otherTenantId = id("other");
  const sender = id("sender"), receiver = id("receiver");
  const receiverMembership = id("receiver-membership");
  const person = id("person"), self = id("self"), otherPerson = id("foreign-person");
  const goal = id("goal"), otherGoal = id("foreign-goal");
  beforeAll(async () => {
    ({ prisma: db, pool } = await createSafeTestPrismaClient());
    state.client = db;
    await db.tenant.createMany({data:[tenantId,otherTenantId].map(id=>({id,key:id,name:"Synthetic club"}))});
    await db.user.createMany({data:[sender,receiver].map(userId=>({id:userId,tenantId,email:userId+"@example.invalid",firstName:"Synthetic",lastName:"User",passwordHash:"!"}))});
    await db.tenantMembership.createMany({data:[{id:id("sender-membership"),tenantId,userId:sender},{id:receiverMembership,tenantId,userId:receiver}]});
    await db.person.createMany({data:[
      {id:person,tenantId,userId:receiver,firstName:"Fixture",lastName:"Receiver"},
      {id:self,tenantId,userId:sender,firstName:"Fixture",lastName:"Sender"},
      {id:otherPerson,tenantId:otherTenantId,firstName:"Fixture",lastName:"Other"},
    ]});
    await db.target.createMany({data:[{id:goal,tenantId,title:"Sensitive goal title"},{id:otherGoal,tenantId:otherTenantId,title:"Other goal"}]});
  });
  afterAll(async()=>{await db?.$disconnect();await pool?.end();});
  beforeEach(async()=>{
    vi.resetAllMocks();
    state.access.mockResolvedValue({ok:true,context:{tenantId,actorUserId:sender,actor:{userId:sender,tenantId,permissionKeys:["people.view","targets.manage"]}}});
    state.guard.mockResolvedValue({ok:true});
    state.reader.mockImplementation(async (tenantId, userId) => ({tenantId,userId,permissionKeys:["targets.view"],roleKeys:[],orgUnitIds:[],targetGroupIds:[]}));
    state.auth.mockResolvedValue({user:{id:sender}});
    await db.target.update({where:{id:goal},data:{status:"ACTIVE",responsiblePersonId:null}});
    await db.notification.deleteMany({where:{tenantId}});
    await db.tenantMembership.update({where:{tenantId_userId:{tenantId,userId:receiver}},data:{isActive:true}});
    await db.person.update({where:{id:person},data:{isActive:true}});
    await db.userNotificationPreference.deleteMany({where:{tenantId,userId:receiver}});
    for(const i of [1,2]) await db.notification.create({data:{
      tenantId,recipientUserId:receiver,type:"TASK_ASSIGNED",category:"TASK",title:"Existing",body:"Existing",href:"/dashboard",
      deduplicationKey:id("prior-"+i),deliveries:{create:{tenantId,channel:"IN_APP",status:"SENT"}},
    }});
  });
  const request = (body:unknown)=>new NextRequest("http://127.0.0.1/goal",{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
  const save = (personId:string|null, previousId:string|null=null, targetId=goal)=>assign(request({personId,previousId}),{params:Promise.resolve({id:targetId})});
  function receiverSession(overrides:Record<string,unknown>={}) {
    state.auth.mockResolvedValueOnce({user:{id:receiver,activeTenantId:tenantId,activeMembershipId:receiverMembership,...overrides}});
  }
  const getBadge=()=>bell(new Request("http://127.0.0.1/api/notifications/summary?view=badge&tenantId=other"));
  const badge=async()=>{receiverSession();const res=await getBadge();expect(res.status).toBe(200);return (await res.json()).unreadCount;};
  const notices=()=>db.notification.findMany({where:{tenantId,type:"TARGET_ASSIGNED"},include:{deliveries:true}});
  it("creates exactly one unread notification in the real list-assignment transaction", async()=>{
    expect(await badge()).toBe(2);
    expect((await save(person)).status).toBe(200);
    expect(await badge()).toBe(3);
    const [notice]=await notices();
    expect(notice).toMatchObject({tenantId,recipientUserId:receiver,href:"/vereinsleitung/targets/"+goal});
    expect(JSON.stringify(notice)).not.toContain("Sensitive goal title");
    expect(notice.deliveries.map(d=>d.channel+":"+d.status).sort()).toEqual(["EMAIL:SKIPPED","IN_APP:SENT","PUSH:SKIPPED"]);
    expect((await save(person)).status).toBe(409);
    expect((await save(person,person)).status).toBe(200);
    expect(await badge()).toBe(3);
    expect(await db.auditLog.count({where:{tenantId,entityId:goal,action:"GOAL_ASSIGNED"}})).toBe(1);
    receiverSession();
    expect((await markRead(request({read:true}),{params:Promise.resolve({notificationId:notice.id})})).status).toBe(200);
    expect(await badge()).toBe(2);
    expect((await save(null,person)).status).toBe(200);
    expect((await save(person)).status).toBe(200);
    expect(await badge()).toBe(3);
    expect(await notices()).toHaveLength(2);
  });
  it("uses the same producer when editing the summary", async()=>{
    const previous=await db.target.findUniqueOrThrow({where:{id:goal}});
    const body={field:"summary",before:previous.updatedAt.toISOString(),value:{responsiblePersonId:person}};
    expect((await summary(request(body),{params:Promise.resolve({id:goal})})).status).toBe(200);
    expect(await badge()).toBe(3);
    expect((await summary(request(body),{params:Promise.resolve({id:goal})})).status).toBe(409);
    expect(await notices()).toHaveLength(1);
  });
  it("blocks foreign goals and foreign/inactive people and never creates a notification for self-assignment", async()=>{
    expect((await save(otherPerson)).status).toBe(404);
    expect((await save(person,null,otherGoal)).status).toBe(409);
    await db.person.update({where:{id:person},data:{isActive:false}});
    expect((await save(person)).status).toBe(404);
    expect((await save(self)).status).toBe(200);
    expect(await badge()).toBe(2);
    expect(await notices()).toHaveLength(0);
  });
  it("permits assignment but does not notify a person without active club membership",async()=>{
    await db.tenantMembership.update({where:{tenantId_userId:{tenantId,userId:receiver}},data:{isActive:false}});
    expect((await save(person)).status).toBe(200);
    expect(await notices()).toHaveLength(0);
    receiverSession();
    expect((await getBadge()).status).toBe(401);
  });
  it("permits assignment but does not notify if recipient cannot read the goal",async()=>{
    state.reader.mockResolvedValue(null);
    expect((await save(person)).status).toBe(200);
    expect(await notices()).toHaveLength(0);
  });
  it("honors in-app opt-out even if older preferences request outbound channels",async()=>{
    await db.userNotificationPreference.create({data:{tenantId,userId:receiver,notificationType:"TARGET_ASSIGNED",inAppEnabled:false,emailEnabled:true,pushEnabled:true}});
    expect((await save(person)).status).toBe(200);
    expect(await notices()).toHaveLength(0);
  });
  it("denies stale or substituted identity for badge and marking even if the tenant exists",async()=>{
    const previous=await db.notification.findFirstOrThrow({where:{tenantId,recipientUserId:receiver}});
    receiverSession({activeTenantId:otherTenantId});
    expect((await getBadge()).status).toBe(401);
    receiverSession({activeMembershipId:id("sender-membership")});
    expect((await getBadge()).status).toBe(401);
    receiverSession({id:sender,activeMembershipId:id("sender-membership")});
    expect((await markRead(request({read:true}),{params:Promise.resolve({notificationId:previous.id})})).status).toBe(404);
    expect(await badge()).toBe(2);
  });
  it("does not write a completed goal",async()=>{
    const closed = await db.target.create({data:{tenantId,title:"Closed assignment fixture",status:"COMPLETED"}});
    expect((await save(person,null,closed.id)).status).toBe(409);
    expect((await db.target.findUniqueOrThrow({where:{id:closed.id}})).responsiblePersonId).toBeNull();
    expect(await notices()).toHaveLength(0);
  });
  it("rejects stale assignment requests", async()=>{
    await db.target.update({where:{id:goal},data:{responsiblePersonId:self}});
    expect((await save(person)).status).toBe(409);
    expect((await db.target.findUniqueOrThrow({where:{id:goal}})).responsiblePersonId).toBe(self);
    expect(await notices()).toHaveLength(0);
  });
  it("rolls back ownership, history and notification when delivery insert fails",async()=>{
    const priorEvents = await db.auditLog.count({where:{tenantId,entityId:goal}});
    // This check is applied only to the synthetic recipient's new target delivery.
    await db.$executeRawUnsafe('ALTER TABLE "NotificationDelivery" ADD CONSTRAINT "test_notice_failure" CHECK (channel <> \'PUSH\') NOT VALID');
    try{
      expect((await save(person)).status).toBe(500);
      expect((await db.target.findUniqueOrThrow({where:{id:goal}})).responsiblePersonId).toBeNull();
      expect(await db.auditLog.count({where:{tenantId,entityId:goal}})).toBe(priorEvents);
      expect(await notices()).toHaveLength(0);
    }finally{await db.$executeRawUnsafe('ALTER TABLE "NotificationDelivery" DROP CONSTRAINT "test_notice_failure"');}
  });
});
