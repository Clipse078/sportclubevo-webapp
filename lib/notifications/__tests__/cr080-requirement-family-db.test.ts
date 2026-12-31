import { afterAll,beforeAll,expect,it,vi } from "vitest";
import type { NotificationType,PrismaClient } from "@prisma/client";
import { accessMigratedDatabase } from "../../../scripts/stage/access-memory.mjs";
const holder=vi.hoisted(()=>({db:null as PrismaClient|null,send:vi.fn(async()=>({providerMessageId:"synthetic-provider",from:"fixture.invalid"}))}));
vi.mock("@/lib/db/prisma",()=>({get prisma(){if(!holder.db)throw Error("Disposable database not ready");return holder.db;}}));
vi.mock("@/auth",()=>({auth:vi.fn()}));
vi.mock("../internal-href",()=>({buildNotificationAbsoluteHref:(href:string)=>"https://fixture.invalid"+href}));
vi.mock("../email/notification-email-provider",()=>({getNotificationEmailProvider:()=>({send:holder.send}),NotificationEmailProviderError:class extends Error{code="FIXTURE_FAILURE";}}));
import { getNotificationHeaderSummary,listNotificationsForUser,markNotificationRead,markAllNotificationsRead,setNotificationSnooze } from "../read-service";
import { processPendingNotificationDeliveries } from "../delivery-processor";
import { requirementNoticeEmailDestination } from "../requirement-change-access";
import { requirementPersonalExecutionHref,requirementPersonalInboxHref } from "../deduplication";

let fixture:Awaited<ReturnType<typeof accessMigratedDatabase>>;
const tenantId="req-family-alpha",foreign="req-family-beta",guardian="family-guardian",child="family-child",other="family-other";
const due=new Date("2025-01-01T08:00:00Z");
const email=(id:string)=>id+"@fixture.invalid";
const list=(userId:string)=>listNotificationsForUser({tenantId,userId,filter:"ALL",page:1});
const key=(type:NotificationType,rid:string,user:string,suffix="")=>[type,rid,user,...(suffix?[suffix]:[])].join(":");
type Scenario={id:string;type:NotificationType;recipientId:string;requirementId:string;user?:string;legacy?:boolean;wrongKey?:string;readAt?:Date;email?:boolean};
async function add(s:Scenario){
  const user=s.user??guardian;
  const suffix=s.type==="REQUIREMENT_CHANGED"?"change":s.type==="REQUIREMENT_OVERDUE"||s.type==="REQUIREMENT_REMINDER"?due.toISOString():"";
  await fixture.db.notification.create({data:{id:s.id,tenantId,recipientUserId:user,type:s.type,category:"REQUIREMENT",entityType:"REQUIREMENT",entityId:s.requirementId,
    requirementNoticeRecipientId:s.legacy?null:s.recipientId,title:"PRIVATE "+s.id,body:"PRIVATE CHILD DETAILS",href:"/wrong-stored-link",deduplicationKey:s.wrongKey??key(s.type,s.recipientId,user,suffix),readAt:s.readAt}});
  await fixture.db.notificationDelivery.create({data:{tenantId,notificationId:s.id,channel:"IN_APP",status:"SENT"}});
  if(s.email)await fixture.db.notificationDelivery.create({data:{tenantId,notificationId:s.id,channel:"EMAIL",status:"PENDING"}});
}
beforeAll(async()=>{
  fixture=await accessMigratedDatabase();holder.db=fixture.db;
  const db=fixture.db;
  await db.tenant.createMany({data:[tenantId,foreign].map(id=>({id,key:id,name:"Synthetic club"}))});
  for(const [id,t] of [[guardian,tenantId],[child,tenantId],[other,tenantId],["foreign-child",foreign]]){
    await db.user.create({data:{id,email:email(id),firstName:"Synthetic",lastName:"Person",passwordHash:"not-a-login"}});
    await db.tenantMembership.create({data:{tenantId:t,userId:id}});
    await db.person.create({data:{id:id+"-person",tenantId:t,userId:id,firstName:"Synthetic",lastName:"Person",dateOfBirth:new Date("2014-01-01")}});
  }
  await db.guardianRelationship.create({data:{tenantId,guardianPersonId:guardian+"-person",childPersonId:child+"-person"}});
  for(const [id,t,status,person] of [
    ["req-open",tenantId,"ACTIVE",child],["req-cancel",tenantId,"CANCELLED",child],["req-closed",tenantId,"CLOSED",child],
    ["req-other",tenantId,"ACTIVE",other],["req-foreign",foreign,"ACTIVE","foreign-child"],
    ["req-removed",tenantId,"ACTIVE",child],["req-resolved",tenantId,"ACTIVE",child],["req-stale",tenantId,"ACTIVE",child],
    ["req-optout",tenantId,"ACTIVE",child],["req-read",tenantId,"ACTIVE",child],
  ] as const){
    await db.requirement.create({data:{id,tenantId:t,title:"PRIVATE requirement",status,dueAt:due}});
    await db.requirementRecipient.create({data:{id:id+"-recipient",tenantId:t,requirementId:id,subjectPersonId:person+"-person",...(id==="req-removed"?{removedAt:new Date()}:{}),...(id==="req-resolved"?{resolutionStatus:"RESOLVED" as const}:{})}});
  }
},120_000);
afterAll(async()=>{if(fixture)await fixture.close();});
it("checks all five event types, legacy exact keys, canonical links and fresh guardian scope before count, read and snooze",async()=>{
  const db=fixture.db;
  const open="req-open-recipient";
  for(const s of [
    {id:"assigned",type:"REQUIREMENT_ASSIGNED",recipientId:open,requirementId:"req-open",legacy:true,email:true},
    {id:"reminder",type:"REQUIREMENT_REMINDER",recipientId:open,requirementId:"req-open",email:true},
    {id:"overdue",type:"REQUIREMENT_OVERDUE",recipientId:open,requirementId:"req-open",legacy:true,email:true},
    {id:"changed",type:"REQUIREMENT_CHANGED",recipientId:open,requirementId:"req-open",email:true},
    {id:"cancelled",type:"REQUIREMENT_CANCELLED",recipientId:"req-cancel-recipient",requirementId:"req-cancel",legacy:true,email:true},
    {id:"other",type:"REQUIREMENT_ASSIGNED",recipientId:"req-other-recipient",requirementId:"req-other",legacy:true,email:true},
    {id:"foreign",type:"REQUIREMENT_ASSIGNED",recipientId:"req-foreign-recipient",requirementId:"req-foreign",email:true},
    {id:"removed",type:"REQUIREMENT_ASSIGNED",recipientId:"req-removed-recipient",requirementId:"req-removed",email:true},
    {id:"wrong-record",type:"REQUIREMENT_REMINDER",recipientId:open,requirementId:"req-other",wrongKey:key("REQUIREMENT_REMINDER",open,guardian,due.toISOString()+":r1"),email:true},
    {id:"wrong-key",type:"REQUIREMENT_ASSIGNED",recipientId:open,requirementId:"req-open",legacy:true,wrongKey:key("REQUIREMENT_ASSIGNED",open,other),email:true},
    {id:"cancelled-old-assignment",type:"REQUIREMENT_ASSIGNED",recipientId:"req-cancel-recipient",requirementId:"req-cancel",email:true},
    {id:"closed-history",type:"REQUIREMENT_ASSIGNED",recipientId:"req-closed-recipient",requirementId:"req-closed",email:true},
    {id:"self",type:"REQUIREMENT_ASSIGNED",recipientId:open,requirementId:"req-open",user:child,email:true},
  ] satisfies Scenario[])await add(s);
  expect((await getNotificationHeaderSummary(tenantId,guardian,"badge")).unreadCount).toBe(6);
  const result=await list(guardian);
  expect(result.items.map(row=>row.id).sort()).toEqual(["assigned","cancelled","changed","closed-history","overdue","reminder"]);
  expect(result.items.find(row=>row.id==="assigned")?.href).toBe(requirementPersonalExecutionHref(open));
  expect(result.items.find(row=>row.id==="cancelled")?.href).toBe(requirementPersonalInboxHref());
  expect(result.items.find(row=>row.id==="changed")?.title).toBe("Anforderung aktualisiert");
  expect(JSON.stringify(result)).not.toContain("/wrong-stored-link");
  expect((await list(child)).items.map(row=>row.id)).toEqual(["self"]);
  for(const id of ["other","foreign","removed","wrong-record","wrong-key","cancelled-old-assignment","self"]){
    await expect(markNotificationRead(tenantId,guardian,id,true)).rejects.toThrow();
    await expect(setNotificationSnooze(tenantId,guardian,id,"hour")).rejects.toThrow();
  }
  await setNotificationSnooze(tenantId,guardian,"assigned","hour");
  expect((await getNotificationHeaderSummary(tenantId,guardian,"badge")).unreadCount).toBe(5);
  await setNotificationSnooze(tenantId,guardian,"assigned","clear");
  await db.guardianRelationship.deleteMany({where:{tenantId,guardianPersonId:guardian+"-person"}});
  expect((await getNotificationHeaderSummary(tenantId,guardian,"badge")).unreadCount).toBe(0);
  expect((await list(guardian)).totalCount).toBe(0);
  expect(await markAllNotificationsRead(tenantId,guardian)).toBe(0);
  expect((await db.notification.findUniqueOrThrow({where:{id:"assigned"}})).readAt).toBeNull();
  await expect(markNotificationRead(tenantId,guardian,"assigned",true)).rejects.toThrow();
  await expect(setNotificationSnooze(tenantId,guardian,"reminder","hour")).rejects.toThrow();
  expect(await processPendingNotificationDeliveries()).toMatchObject({sent:1,skipped:12,failed:0});
  expect(holder.send).toHaveBeenCalledTimes(1);
  expect(holder.send).toHaveBeenCalledWith(expect.objectContaining({to:email(child),subject:"Neue Anforderung",ctaUrl:"https://fixture.invalid"+requirementPersonalExecutionHref(open)}));
  expect(JSON.stringify(holder.send.mock.calls)).not.toMatch(/PRIVATE|wrong-stored-link/);
},120_000);
it("rechecks queued preferences, read state, resolved records, stale deadlines and current cancellation",async()=>{
  const db=fixture.db;holder.send.mockClear();
  await db.guardianRelationship.create({data:{tenantId,guardianPersonId:guardian+"-person",childPersonId:child+"-person"}});
  for(const s of [
    {id:"resolved-email",type:"REQUIREMENT_ASSIGNED",recipientId:"req-resolved-recipient",requirementId:"req-resolved",email:true},
    {id:"stale-email",type:"REQUIREMENT_OVERDUE",recipientId:"req-stale-recipient",requirementId:"req-stale",email:true},
    {id:"optout-email",type:"REQUIREMENT_REMINDER",recipientId:"req-optout-recipient",requirementId:"req-optout",email:true},
    {id:"read-email",type:"REQUIREMENT_ASSIGNED",recipientId:"req-read-recipient",requirementId:"req-read",readAt:new Date(),email:true},
    {id:"cancel-child",type:"REQUIREMENT_CANCELLED",recipientId:"req-cancel-recipient",requirementId:"req-cancel",user:child,email:true},
  ] satisfies Scenario[])await add(s);
  await db.requirement.update({where:{id:"req-stale"},data:{dueAt:new Date("2028-01-01")}});
  await db.userNotificationPreference.create({data:{tenantId,userId:guardian,notificationType:"REQUIREMENT_REMINDER",inAppEnabled:true,emailEnabled:false,pushEnabled:false}});
  expect(await requirementNoticeEmailDestination(tenantId,child,"cancel-child","wrong@fixture.invalid","REQUIREMENT_CANCELLED")).toBeNull();
  expect(await processPendingNotificationDeliveries()).toMatchObject({sent:1,skipped:4,failed:0});
  expect(holder.send).toHaveBeenCalledTimes(1);
  expect(holder.send).toHaveBeenCalledWith(expect.objectContaining({to:email(child),subject:"Anforderung aufgehoben",ctaUrl:"https://fixture.invalid"+requirementPersonalInboxHref()}));
  expect(JSON.stringify(holder.send.mock.calls)).not.toContain("PRIVATE");
},120_000);
