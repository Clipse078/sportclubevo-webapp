import { afterAll,beforeAll,expect,test } from "vitest";
import { readFileSync } from "node:fs";
import { accessDatabase } from "./access-memory.mjs";
import { structureShapeRefreshPlan } from "./structure-shape-refresh.mjs";
import { parseTargetGroupRuleJson } from "../../lib/communication/zielgruppen/rule-document";
import { validateCommunicationAudienceSpec } from "../../lib/communication/platform/audience/zielgruppe-validation";

let fixture,db,local;
const tenant="sce-stage-fca";
const snapshot={sponsorOrganisations:4,targetGroups:2};
const source=readFileSync(new URL("./structure-shape-refresh-source.sql",import.meta.url),"utf8");
beforeAll(async()=>{
  fixture=await accessDatabase();db=fixture.db;
  local=(await db.$queryRawUnsafe("SELECT current_database() AS name"))[0].name;
  await db.tenant.create({data:{id:tenant,key:"fc-allschwil-stage",name:"Fictional STAGE"}});
  await db.tenant.create({data:{id:"other",key:"other",name:"Fictional other",status:"INACTIVE"}});
  for(const [id,tenantId,status] of [["unit-a",tenant,"ACTIVE"],["unit-b",tenant,"ACTIVE"],["foreign","other","ACTIVE"],["archived",tenant,"ARCHIVED"]]){
    await db.orgUnit.create({data:{id,tenantId,key:id,name:"Fictional unit",status}});
  }
  await db.sponsorOrganisation.create({data:{id:"prior",tenantId:tenant,name:"Existing STAGE edit"}});
  await db.sponsorOrganisation.create({data:{id:"foreign-sponsor",tenantId:"other",name:"Other tenant header"}});
});
afterAll(async()=>fixture?.close());
async function run(plan,{disposeIdentity=false}={}){
  return db.$transaction(async tx=>{
    for(const statement of plan.slice(0,-1)){
      const sql=disposeIdentity?statement.replaceAll("current_database()='sce_acceptance'",`current_database()='${local}'`):statement;
      await tx.$executeRawUnsafe(sql);
    }
    return (await tx.$queryRawUnsafe(plan.at(-1)))[0];
  });
}
test("accepts bounded counts only, no raw fields or source IDs",()=>{
  for(const bad of [{...snapshot,name:"private"},{...snapshot,sponsorOrganisations:"44"},{...snapshot,targetGroups:31},{...snapshot,sponsorOrganisations:-1},{...snapshot,targetGroups:1.5}]){
    expect(()=>structureShapeRefreshPlan(bad)).toThrow("Invalid count-only");
  }
  expect(source).not.toMatch(/SELECT\s+[^\n]*(name|title|ruleJson|email|amount)/i);
});
test("hosted identity guard rejects disposable database before mutation",async()=>{
  await expect(run(structureShapeRefreshPlan(snapshot))).rejects.toThrow();
  expect(await db.sponsorOrganisation.count({where:{tenantId:tenant}})).toBe(1);
  expect(await db.targetGroup.count({where:{tenantId:tenant}})).toBe(0);
});
test("disposable only: unknown active tenant or too few units aborts before writes",async()=>{
  await db.tenant.update({where:{id:"other"},data:{status:"ACTIVE"}});
  try {
    await expect(run(structureShapeRefreshPlan(snapshot),{disposeIdentity:true})).rejects.toThrow();
  } finally {
    await db.tenant.update({where:{id:"other"},data:{status:"INACTIVE"}});
  }
  await expect(run(structureShapeRefreshPlan({...snapshot,targetGroups:3}),{disposeIdentity:true})).rejects.toThrow();
  expect(await db.sponsorOrganisation.count({where:{tenantId:tenant}})).toBe(1);
  expect(await db.targetGroup.count({where:{tenantId:tenant}})).toBe(0);
});
test("disposable only: fictional count, stage-only definitions, no overwrite, publication or contact",async()=>{
  const plan=structureShapeRefreshPlan(snapshot);
  expect(await run(plan,{disposeIdentity:true})).toMatchObject({sponsorOrganisations:4,targetGroups:2,fictionalSponsors:3,fictionalGroups:2});
  const headers=await db.sponsorOrganisation.findMany({where:{tenantId:tenant,id:{startsWith:"sce-refresh-shape-v1-"}},include:{contacts:true,contracts:true}});
  expect(headers).toHaveLength(3);
  for(const h of headers)expect(h).toMatchObject({websiteVisible:false,infoboardVisible:false,companyEmail:null,invoiceEmail:null,companyPhone:null,websiteUrl:null,notes:null,contacts:[],contracts:[]});
  const groups=await db.targetGroup.findMany({where:{tenantId:tenant},orderBy:{id:"asc"}});
  expect(groups).toHaveLength(2);
  for(const [i,g] of groups.entries()){
    const parsed=parseTargetGroupRuleJson(g.ruleJson);
    expect(parsed.schemaVersion).toBe(2);
    expect(validateCommunicationAudienceSpec(parsed.audience)).toBeNull();
    expect(parsed.resolverClause).toEqual({type:"orgUnitIds",value:[["unit-a","unit-b"][i]]});
    expect(parsed.audience.components[0].explicit).toBeUndefined();
    expect(parsed.audience.components[0].external).toBeUndefined();
  }
  expect(await db.sponsorOrganisation.findUnique({where:{id:"prior"}})).toMatchObject({name:"Existing STAGE edit"});
  expect(await db.sponsorOrganisation.count({where:{tenantId:"other"}})).toBe(1);
  expect(await db.targetGroup.count({where:{tenantId:"other"}})).toBe(0);
  // Idempotent repeat does not overwrite later STAGE edits.
  await db.sponsorOrganisation.update({where:{id:headers[0].id},data:{name:"Edited fictional sponsor"}});
  expect(await run(plan,{disposeIdentity:true})).toMatchObject({fictionalSponsors:3,fictionalGroups:2});
  expect(await db.sponsorOrganisation.findUnique({where:{id:headers[0].id}})).toMatchObject({name:"Edited fictional sponsor"});
  // A changed snapshot requiring additional rows stops for operator review.
  await expect(run(structureShapeRefreshPlan({...snapshot,sponsorOrganisations:5}),{disposeIdentity:true})).rejects.toThrow();
  expect(await db.sponsorOrganisation.count({where:{tenantId:tenant}})).toBe(4);
});
test("source projection returns aggregate counts for one verified live-key tenant only",async()=>{
  await db.tenant.create({data:{id:"fictional-live",key:"fc-allschwil",name:"Only counts"}});
  await db.sponsorOrganisation.create({data:{id:"not-exported",tenantId:"fictional-live",name:"Private name must never export",companyEmail:"private@example.invalid"}});
  expect(await db.$queryRawUnsafe(source)).toEqual([]);
  const result=await db.$queryRawUnsafe(source.replace("current_database()='neondb'",`current_database()='${local}'`));
  expect(result).toEqual([{snapshot:{sponsorOrganisations:1,targetGroups:0}}]);
});
test("disposable volume rehearsal: 3 existing headers plus 41 fictional, six valid groups",async()=>{
  const volume=await accessDatabase();
  try{
    const vdb=volume.db, name=(await vdb.$queryRawUnsafe("SELECT current_database() AS name"))[0].name;
    await vdb.tenant.create({data:{id:tenant,key:"fc-allschwil-stage",name:"Fictional volume tenant"}});
    await vdb.sponsorOrganisation.createMany({data:Array.from({length:3},(_,i)=>({id:"keep-"+i,tenantId:tenant,name:"Existing synthetic "+i}))});
    await vdb.orgUnit.createMany({data:Array.from({length:16},(_,i)=>({id:"unit-"+i,tenantId:tenant,key:"unit-"+i,name:"Synthetic unit "+i}))});
    const plan=structureShapeRefreshPlan({sponsorOrganisations:44,targetGroups:6});
    const receipt=await vdb.$transaction(async tx=>{
      for(const sql of plan.slice(0,-1))await tx.$executeRawUnsafe(sql.replaceAll("current_database()='sce_acceptance'",`current_database()='${name}'`));
      return (await tx.$queryRawUnsafe(plan.at(-1)))[0];
    });
    expect(receipt).toMatchObject({sponsorOrganisations:44,fictionalSponsors:41,targetGroups:6,fictionalGroups:6});
    expect(await vdb.sponsorOrganisation.count({where:{tenantId:tenant,id:{startsWith:"keep-"}}})).toBe(3);
    expect(await vdb.sponsorContact.count()).toBe(0);
    expect(await vdb.sponsorContract.count()).toBe(0);
  }finally{await volume.close();}
},45_000); // Schema-only disposable setup, not a runtime performance target.
