import { randomUUID } from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createSafeTestPrismaClient } from "@/lib/test/safe-test-prisma";
import { canRunDbMutatingIntegrationTests } from "@/lib/test/safe-test-database";
import type { TaskDto } from "../types";

const state = vi.hoisted(() => ({ client: undefined as PrismaClient | undefined }));
vi.mock("@/lib/db/prisma", () => ({ get prisma() { return state.client; } }));
import { enrichTaskDtosWithResponsibleDisplayNames } from "../task-assignee-display";
import { loadVisibleTaskRows } from "@/lib/club-development/target-connected-tasks";
const run = canRunDbMutatingIntegrationTests() ? describe : describe.skip;

run("Resolved person preview scope", () => {
  let db: PrismaClient;
  let pool: ReturnType<typeof createSafeTestPrismaClient>["pool"];
  const prefix = "synthetic-preview-" + randomUUID();
  const id = (suffix: string) => prefix + "-" + suffix;
  const tenantId = id("a"), other = id("b"), task = id("task");
  const keys = ["valid","no-photo","inactive-person","foreign-person","inactive-account","revoked","legacy"];
  beforeAll(async () => {
    ({ prisma: db, pool } = await createSafeTestPrismaClient());
    state.client = db;
    await db.tenant.createMany({ data: [tenantId,other].map(id => ({ id, key:id, name:"Synthetic club" })) });
    await db.user.createMany({ data: keys.map(key => ({ id:id(key), email:id(key)+"@example.invalid", firstName:"Fixture", lastName:key,
      passwordHash:"!", isActive:key!=="inactive-account" })) });
    await db.tenantMembership.createMany({ data: keys.map(key => ({ tenantId,userId:id(key),isActive:key!=="revoked" })) });
    await db.person.createMany({ data: keys.filter(k=>k!=="legacy").map(key => ({
      tenantId:key==="foreign-person"?other:tenantId, userId:id(key), firstName:"Fixture", lastName:key, isActive:key!=="inactive-person",
      imageUrl:key==="no-photo"?null:"/fixture/"+key+".png",
    })) });
    await db.task.create({ data: { id:task, tenantId, title:"Synthetic task" } });
    await db.taskAssignee.createMany({ data: keys.map(key => ({ tenantId,taskId:task,userId:id(key) })) });
  },120_000);
  afterAll(async()=>{await db?.$disconnect();await pool?.end();});
  it("only marks an active linked tenant person with a live account and membership as eligible",async()=>{
    const dto = { assignees: keys.map(key=>({userId:id(key),firstName:"Fixture",lastName:key,displayName:key,assignedAt:""})) } as TaskDto;
    const [enriched] = await enrichTaskDtosWithResponsibleDisplayNames(tenantId,[dto]);
    expect(enriched.assignees.filter(a=>a.resolvedPerson).map(a=>a.userId)).toEqual([id("valid"),id("no-photo")]);
    expect(enriched.assignees.find(a=>a.userId===id("no-photo"))?.imageUrl).toBeNull();
    expect(enriched.assignees.find(a=>a.userId===id("foreign-person"))?.imageUrl).toBeNull();
    expect(enriched.assignees.find(a=>a.userId===id("inactive-person"))?.imageUrl).toBeNull();
  });
  it("applies the same live identity rule to connected and backlog task rows",async()=>{
    // This helper only receives task IDs that the canonical delivery index authorized.
    const actor={tenantId,userId:id("valid"),permissionKeys:["tasks.view"],roleKeys:[],orgUnitIds:[],targetGroupIds:[]};
    const [row]=await loadVisibleTaskRows(actor,[task],"/vereinsleitung/club-entwicklung");
    expect(row.people?.filter(p=>p.resolvedPerson).map(p=>p.name).sort()).toEqual(["Fixture no-photo","Fixture valid"]);
    await db.tenantMembership.update({where:{tenantId_userId:{tenantId,userId:id("valid")}},data:{isActive:false}});
    try{
      const [refreshed]=await loadVisibleTaskRows(actor,[task],"/vereinsleitung/club-entwicklung");
      expect(refreshed.people?.filter(p=>p.resolvedPerson).map(p=>p.name)).toEqual(["Fixture no-photo"]);
    } finally { await db.tenantMembership.update({where:{tenantId_userId:{tenantId,userId:id("valid")}},data:{isActive:true}}); }
    expect(await loadVisibleTaskRows({...actor,tenantId:other},[task],"/")).toEqual([]);
  });
});
