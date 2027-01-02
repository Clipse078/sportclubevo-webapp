import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { accessMigratedDatabase } from "../../../scripts/stage/access-memory.mjs";
import { familyDirectoryChildren, familyEdges } from "../family-edges";

vi.mock("@/lib/db/prisma", () => ({ prisma: {} }));

let fixture:Awaited<ReturnType<typeof accessMigratedDatabase>>;
const a="family-dir-a", b="family-dir-b", scale="family-dir-scale", day="2027-01-01";
const junior=new Date("2016-01-01T00:00:00Z");
const person=(tenantId:string,id:string,props:{dateOfBirth?:Date;displayName?:string;email?:string;phone?:string;imageUrl?:string;isActive?:boolean}={})=>({
  tenantId,id,firstName:id,lastName:"Fixture",...props,
});
beforeAll(async()=>{
  fixture=await accessMigratedDatabase();
  const {db}=fixture;
  await db.tenant.createMany({data:[a,b,scale].map(id=>({id,key:id,name:id}))});
  await db.person.createMany({data:[
    person(a,"child-explicit",{dateOfBirth:junior,displayName:"Explicit child"}),
    person(a,"child-import",{dateOfBirth:junior,displayName:"Imported child"}),
    person(a,"child-ambiguous",{dateOfBirth:junior}),
    person(a,"child-inactive-parent",{dateOfBirth:junior}),
    person(a,"child-18",{dateOfBirth:new Date("2009-01-01T00:00:00Z")}),
    person(a,"guardian-explicit",{email:"explicit@example.invalid",phone:"0761234567",imageUrl:"https://example.invalid/explicit.webp"}),
    person(a,"guardian-import",{email:"unique@example.invalid",phone:"0762345678"}),
    person(a,"guardian-ambiguous-1",{email:"ambiguous@example.invalid"}),
    person(a,"guardian-ambiguous-2",{email:"ambiguous@example.invalid"}),
    person(a,"guardian-inactive",{email:"inactive@example.invalid",isActive:false}),
    person(b,"guardian-other-tenant",{email:"unique@example.invalid"}),
  ]});
  await db.guardianRelationship.createMany({data:[
    {tenantId:a,childPersonId:"child-explicit",guardianPersonId:"guardian-explicit"},
    {tenantId:a,childPersonId:"child-18",guardianPersonId:"guardian-explicit"},
  ]});
  await db.personImportContactSnapshot.createMany({data:[
    ["child-import","unique@example.invalid"],
    ["child-ambiguous","ambiguous@example.invalid"],
    ["child-inactive-parent","inactive@example.invalid"],
  ].map(([personId,email],index)=>({
    tenantId:a,personId,source:"fixture-import",externalPersonId:personId,
    fingerprint:String(index+1).padStart(64,"0"),contactJson:{guardians:[{email,phone:""}]},
  }))});
  await db.person.createMany({data:Array.from({length:400},(_,i)=>[
    person(scale,"scale-child-"+i,{dateOfBirth:junior,displayName:"Young fixture "+i,imageUrl:"https://example.invalid/child.webp"}),
    person(scale,"scale-parent-"+i,{email:"fixture-"+i+"@example.invalid",phone:"0761234567",imageUrl:"https://example.invalid/parent.webp"}),
  ]).flat()});
  await db.guardianRelationship.createMany({data:Array.from({length:400},(_,i)=>({
    tenantId:scale,childPersonId:"scale-child-"+i,guardianPersonId:"scale-parent-"+i,
  }))});
},120_000);
afterAll(async()=>{await fixture?.close();},120_000);

describe("family directory narrow tenant projection",()=>{
  it("is exactly equivalent to the existing navigation edges while omitting contact, images and source identifiers",async()=>{
    const db=fixture.db;
    const [full,narrow]=await Promise.all([familyEdges(a,day,null,db),familyDirectoryChildren(a,day,undefined,db)]);
    expect(full.map(({parentId,childName})=>({parentId,childName}))).toEqual(narrow);
    expect(narrow).toEqual([
      {parentId:"guardian-explicit",childName:"Explicit child"},
      {parentId:"guardian-import",childName:"Imported child"},
    ]);
    expect(full.find(row=>row.parentId==="guardian-import")?.imported).toBe(true);
    expect(full.find(row=>row.parentId==="guardian-explicit")?.imported).toBe(false);
    expect(narrow.every(row=>Object.keys(row).sort().join(",")==="childName,parentId")).toBe(true);
    expect(JSON.stringify(narrow)).not.toMatch(/@example\.invalid|0761234567|https:\/\//);
  });
  it("applies a bounded parent window only after global ambiguity and exact tenant checks",async()=>{
    const db=fixture.db;
    expect(await familyDirectoryChildren(a,day,["guardian-ambiguous-1"],db)).toEqual([]);
    expect(await familyDirectoryChildren(a,day,["guardian-other-tenant"],db)).toEqual([]);
    expect(await familyDirectoryChildren(b,day,["guardian-import"],db)).toEqual([]);
    expect(await familyDirectoryChildren(a,day,["guardian-import","guardian-import"],db)).toEqual([
      {parentId:"guardian-import",childName:"Imported child"},
    ]);
    expect((await familyEdges(a,day,"guardian-explicit",db)).map(row=>row.childId)).toEqual(["child-explicit"]);
  });
  it("empty and malformed windows never query; map unexpected client fields away",async()=>{
    const raw=vi.fn().mockResolvedValue([{parentId:"guardian",childName:"Child",parentEmail:"fixture@example.invalid"}]);
    const db={$queryRaw:raw} as unknown as NonNullable<Parameters<typeof familyDirectoryChildren>[3]>;
    expect(await familyDirectoryChildren(a,day,[],db)).toEqual([]);
    await expect(familyDirectoryChildren(a,day,Array.from({length:101},(_,i)=>String(i)),db)).rejects.toThrow("Invalid family directory page");
    await expect(familyDirectoryChildren(a,day,[""],db)).rejects.toThrow("Invalid family directory page");
    expect(raw).not.toHaveBeenCalled();
    expect(await familyDirectoryChildren(a,day,["guardian"],db)).toEqual([{parentId:"guardian",childName:"Child"}]);
    expect(raw).toHaveBeenCalledTimes(1);
  });
  it("preserves 400 links across 800 synthetic people and reduces query result bytes",async()=>{
    const db=fixture.db;
    const full=await familyEdges(scale,day,null,db), narrow=await familyDirectoryChildren(scale,day,undefined,db);
    expect(full).toHaveLength(400);
    expect(narrow).toEqual(full.map(({parentId,childName})=>({parentId,childName})));
    const wholeBytes=Buffer.byteLength(JSON.stringify(full)),narrowBytes=Buffer.byteLength(JSON.stringify(narrow));
    expect(narrowBytes).toBeLessThan(wholeBytes/2);
    expect(await familyDirectoryChildren(scale,day,["scale-parent-399"],db)).toEqual([{parentId:"scale-parent-399",childName:"Young fixture 399"}]);
    console.log("SCE_DIRECTORY_FAMILY_SCALE",JSON.stringify({people:800,links:400,wholeBytes,narrowBytes}));
  },120_000);
});
