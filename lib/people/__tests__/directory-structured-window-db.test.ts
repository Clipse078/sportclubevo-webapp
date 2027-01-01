import { beforeAll,afterAll,describe,expect,it,vi } from "vitest";
import { Prisma } from "@prisma/client";
import { accessMigratedDatabase } from "../../../scripts/stage/access-memory.mjs";
import { assertSafeTestDatabase } from "@/lib/test/safe-test-database";
import { createSafeTestPrismaClient } from "@/lib/test/safe-test-prisma";
import { assertVerificationMutationAuthorized } from "@/lib/test/safe-verification-database";
import { getPersonDirectoryRows } from "../queries";
import { familyDirectoryChildren } from "../family-edges";
import { buildDirectoryWindow, DIRECTORY_ROLES, initialDirectoryFilter, type DirectoryFilter } from "../directory-window";
import { readStructuredDirectoryWindow } from "../directory-window-reader";
import { selectStructuredDirectoryPage } from "../directory-window-sql";

vi.mock("@/lib/db/prisma",()=>({prisma:{}}));
const realPostgres=process.env.SCE_DIRECTORY_REAL_POSTGRES==="1";
let fixture:Pick<Awaited<ReturnType<typeof accessMigratedDatabase>>,"db"|"close">;
const tenant="directory-window-sql-a",foreign="directory-window-sql-b",day="2027-01-01";
const id=(i:number)=>"dir-sql-"+String(i).padStart(4,"0");
let current="dir-sql-season-current";
const old="dir-sql-season-old",team="dir-sql-team",unit="dir-sql-unit";
const junior=new Date("2016-01-01T00:00:00Z");
const empty=initialDirectoryFilter();

beforeAll(async()=>{
  if(realPostgres){
    if(process.env.CI!=="true"||process.env.APP_ENV!=="local")throw Error("CI disposable PostgreSQL only");
    assertVerificationMutationAuthorized();
    const target=assertSafeTestDatabase(),parsed=new URL(target);
    if(target!==process.env.DATABASE_URL_VERIFICATION||parsed.hostname!=="127.0.0.1"||parsed.port!=="5432"||parsed.pathname!=="/sce_ds2_07g_verification")throw Error("Exact disposable loopback verification database required");
    const {prisma,pool}=createSafeTestPrismaClient();
    fixture={db:prisma,async close(){try{await prisma.$disconnect();}finally{await pool.end();}}};
  }else fixture=await accessMigratedDatabase();
  const db=fixture.db;
  await db.tenant.createMany({data:[tenant,foreign].map(value=>({id:value,key:value,name:value}))});
  const active=await db.season.findFirst({where:{isActive:true},select:{id:true}});
  if(active) current=active.id;
  else await db.season.create({data:{id:current,key:"dir-sql-current",name:"Current fixture",isActive:true,startDate:new Date("2026-07-01"),endDate:new Date("2027-06-30")}});
  await db.season.create({data:{id:old,key:"dir-sql-old",name:"Historic fixture",isActive:false,startDate:new Date("2025-07-01"),endDate:new Date("2026-06-30")}});
  await db.orgUnit.createMany({data:[
    {id:unit,tenantId:tenant,key:unit,name:"Scoped unit"},
    {id:unit+"-legacy",tenantId:null,key:unit+"-legacy",name:"Legacy unit"},
    {id:unit+"-foreign",tenantId:foreign,key:unit+"-foreign",name:"Foreign unit"},
  ]});
  await db.team.createMany({data:[
    {id:team,tenantId:tenant,slug:team,name:"Scoped team",category:"JUNIOREN"},
    {id:team+"-foreign",tenantId:foreign,slug:team+"-foreign",name:"Foreign team",category:"JUNIOREN"},
  ]});
  await db.teamSeason.createMany({data:[
    {id:team+"-current",teamId:team,seasonId:current,displayName:"Scoped current"},
    {id:team+"-old",teamId:team,seasonId:old,displayName:"Scoped historical"},
    {id:team+"-foreign-current",teamId:team+"-foreign",seasonId:current,displayName:"Foreign current"},
  ]});
  const personData=Array.from({length:850},(_,i)=>({
    id:id(i),tenantId:tenant,firstName:"Fixture",lastName:String(i<2?0:i).padStart(4,"0"),
    email:i===790?"parent@test.invalid":i===791?"ambiguous@test.invalid":i===792?"ambiguous@test.invalid":i===793?"import@test.invalid":null,
    imageUrl:"https://example.invalid/"+id(i),
    isActive:i!==9,isPlayer:i===0||i===9,isTrainer:i===1,isReferee:i===3,isFunctionary:i===4,
    customFunctions:i===2?["Club custom"]:[],
    ...(i===5?{footballJson:{externalTeams:["\u00a0","",17]}}:i===6?{footballJson:{externalTeams:["External club",false]}}:{}),
    ...(i>=20&&i<=23?{dateOfBirth:junior,displayName:"Young fixture "+i}:{}),
  }));
  await db.person.createMany({data:[...personData,{id:"dir-sql-foreign",tenantId:foreign,firstName:"Foreign",lastName:"0000",email:"import@test.invalid",isPlayer:true}]});
  const category=await db.membershipCategory.create({data:{tenantId:tenant,name:"Élite fixture",normalizedName:"élite fixture",colorHex:"#123456",legacyType:"PASSIVE_MEMBER"}});
  await db.personMembership.createMany({data:[
    {tenantId:tenant,personId:id(7),startsAt:new Date(day),endsAt:new Date(day)},
    {id:"csv-membership-dir-sql",tenantId:tenant,personId:id(7),startsAt:new Date(day),notes:"CSV-Kategorie: Legacy fixture"},
    {tenantId:tenant,personId:id(7),startsAt:new Date(day),categoryId:category.id,membershipType:"PASSIVE_MEMBER"},
    {tenantId:tenant,personId:id(8),startsAt:new Date("2025-01-01"),endsAt:new Date("2026-12-31")},
    {tenantId:tenant,personId:id(18),startsAt:new Date("2027-01-02")},
    {tenantId:tenant,personId:id(19),startsAt:new Date("2025-01-01"),status:"ENDED"},
  ]});
  await db.personAssignment.createMany({data:[
    {tenantId:tenant,personId:id(10),orgUnitId:unit,teamId:team,functionKey:"FREIWILLIGER"},
    {tenantId:tenant,personId:id(11),orgUnitId:unit+"-legacy",functionKey:"VORSTANDSMITGLIED"},
    {tenantId:tenant,personId:id(16),orgUnitId:unit,seasonId:old,functionKey:"SPIELER"},
    {tenantId:tenant,personId:id(17),orgUnitId:unit,status:"INACTIVE",functionKey:"SPIELER"},
    {tenantId:foreign,personId:"dir-sql-foreign",orgUnitId:unit+"-foreign",teamId:team+"-foreign",functionKey:"SPIELER"},
  ]});
  await db.playerSquadMember.createMany({data:[
    {personId:id(12),teamSeasonId:team+"-current",status:"INJURED"},
    {personId:id(15),teamSeasonId:team+"-old"},
  ]});
  await db.teamStaffAssignment.create({data:{personId:id(13),teamSeasonId:team+"-current",role:"CARE",updatedBy:"fixture"}});
  await db.trainerTeamMember.create({data:{personId:id(14),teamSeasonId:team+"-current"}});
  await db.guardianRelationship.create({data:{tenantId:tenant,childPersonId:id(20),guardianPersonId:id(790)}});
  await db.personImportContactSnapshot.createMany({data:[
    {tenantId:tenant,personId:id(21),source:"dir-fixture",externalPersonId:id(21),fingerprint:"1".repeat(64),contactJson:{guardians:[{email:"ambiguous@test.invalid"}]}},
    {tenantId:tenant,personId:id(22),source:"dir-fixture",externalPersonId:id(22),fingerprint:"2".repeat(64),contactJson:{guardians:[{email:"import@test.invalid"}]}},
  ]});
},120_000);
afterAll(async()=>{await fixture?.close();},120_000);

async function canonical(contact:boolean) {
  const {db}=fixture;
  const people=await getPersonDirectoryRows(tenant,day,contact,true,{db});
  const family=contact?await familyDirectoryChildren(tenant,day,undefined,db):[];
  return people.map(p=>({...p,linkedChildren:family.filter(f=>f.parentId===p.id).map(f=>f.childName).length?family.filter(f=>f.parentId===p.id).map(f=>f.childName):undefined}));
}
async function actual(contact:boolean,filter:DirectoryFilter) {
  return readStructuredDirectoryWindow(fixture.db,tenant,day,contact,filter);
}

describe("structured directory DB page and canonical parity",()=>{
  it("matches all eight current role filters, both statuses, stable order and clamped pages",async()=>{
    const all=await canonical(false);
    for(const status of ["active","inactive"] as const) for(const role of DIRECTORY_ROLES){
      for(const page of [0,99]){
        const filter={...empty,status,role,page};
        const expected=buildDirectoryWindow(all,filter);
        expect(await actual(false,filter)).toEqual(expected);
      }
    }
    expect((await actual(false,empty)).rows.slice(0,2).map(p=>p.id)).toEqual([id(0),id(1)]);
    expect((await actual(false,empty)).allCount).toBe(850);
  },120_000);
  it("retains canonical independent org/team filters, current season staffing and membership on exit day",async()=>{
    const all=await canonical(false);
    for(const f of [
      {...empty,teamId:team},
      {...empty,orgUnitId:unit},
      {...empty,orgUnitId:unit+"-legacy"},
      {...empty,role:"trainer_staff" as const,teamId:team},
      {...empty,teamId:team,orgUnitId:unit},
      {...empty,teamId:team+"-foreign"},
      {...empty,orgUnitId:unit+"-foreign"},
    ])expect(await actual(false,f)).toEqual(buildDirectoryWindow(all,f));
    const members=await actual(false,{...empty,role:"mitglieder"});
    expect(members.rows.map(r=>r.id)).toEqual([id(7)]);
    expect(members.rows[0].club?.memberships).toEqual(expect.arrayContaining(["Aktivmitglied","Legacy fixture","Élite fixture"]));
    expect(members.rows[0].club?.membershipColors?.["Élite fixture"]).toBe("#123456");
    expect((await actual(false,{...empty,teamId:team})).rows.map(r=>r.id)).toEqual([id(10),id(12),id(13)]);
  });
  it("resolves explicit and unique imported families globally before paging; denied readers do not classify or see them",async()=>{
    const all=await canonical(true);
    const denied=await canonical(false);
    for(const filter of [{...empty,page:19},{...empty,page:99},{...empty,role:"ohne_zuordnung" as const,page:99}]){
      expect(await actual(true,filter)).toEqual(buildDirectoryWindow(all,filter));
      expect(await actual(false,filter)).toEqual(buildDirectoryWindow(denied,filter));
    }
    const a=await actual(true,{...empty,page:19}),b=await actual(false,{...empty,page:19});
    expect(a.rows.find(r=>r.id===id(790))?.linkedChildren).toEqual(["Young fixture 20"]);
    expect(a.rows.find(r=>r.id===id(793))?.linkedChildren).toEqual(["Young fixture 22"]);
    expect(a.rows.find(r=>r.id===id(791))?.linkedChildren).toBeUndefined();
    expect(b.rows.find(r=>r.id===id(790))?.linkedChildren).toBeUndefined();
    expect(b.rows.every(r=>r.email===null)).toBe(true);
    expect(a.assignedCount).toBe(b.assignedCount+2);
    const deniedSelection=await selectStructuredDirectoryPage(fixture.db,tenant,day,false,{...empty,page:19});
    expect(deniedSelection.details.every(p=>p.email===null)).toBe(true);
    expect(JSON.stringify(deniedSelection)).not.toContain("@test.invalid");
    expect(JSON.stringify(a)).not.toContain("dir-sql-foreign");
  });
  it("does not read for malformed text/tenant and binds all parameters, never returning global contact fields",async()=>{
    const raw=vi.fn().mockResolvedValue([{ids:[],family:[{parentId:"rogue",childName:"private"}],details:[],page:0,pages:1,total:0,allCount:0,statusCount:0,assignedCount:0}]);
    const db={$queryRaw:raw} as unknown as Parameters<typeof selectStructuredDirectoryPage>[0];
    await expect(selectStructuredDirectoryPage(db,"",day,false,empty)).rejects.toThrow();
    await expect(selectStructuredDirectoryPage(db,tenant,day,false,{...empty,query:"literal"})).rejects.toThrow();
    await expect(selectStructuredDirectoryPage(db,tenant,day,false,{...empty,page:-1})).rejects.toThrow();
    expect(raw).not.toHaveBeenCalled();
    const injected="' OR 1=1 --";
    expect((await selectStructuredDirectoryPage(db,tenant,day,false,{...empty,teamId:injected})).family).toEqual([]);
    const bound=raw.mock.calls[0][0] as Prisma.Sql;
    expect(bound.text).not.toContain(injected);
    expect(bound.values).toContain(injected);
    expect(bound.text).not.toContain('"GuardianRelationship"');
    expect(bound.text).not.toContain("p.email");
    expect(bound.text).toContain("page_details AS");
    expect(bound.text).toContain("page_people AS MATERIALIZED");
    expect(bound.text).toContain('p.id=ANY(ARRAY(SELECT id FROM page_rows))');
    expect(bound.text).toContain('FROM page_rows b JOIN page_people p ON p.id=b.id');
    expect(bound.text).not.toContain('FROM page_rows b JOIN "Person" p');
    expect(bound.text).toContain("page_assignment_groups AS");
    expect(bound.text).toContain("page_membership_groups AS");
    expect(bound.text).not.toContain("FROM page_assignment_details a WHERE a.");
    expect(bound.text).not.toContain("FROM page_membership_details m WHERE m.");
    raw.mockResolvedValueOnce([{ids:["missing"],details:[],family:[],page:0,pages:1,total:1,allCount:1,statusCount:1,assignedCount:0}]);
    await expect(selectStructuredDirectoryPage(db,tenant,day,false,empty)).rejects.toThrow("Invalid directory window");
  });
  it("bounds detailed DB results to 40 and records paired query and payload measurements",async()=>{
    const db=fixture.db;
    const filter={...empty,page:19};
    const full=async()=>{
      // Match the predecessor's actual parallel directory/family request.
      const [rows,family]=await Promise.all([
        getPersonDirectoryRows(tenant,day,true,false,{db}),
        familyDirectoryChildren(tenant,day,undefined,db),
      ]);
      const byParent=new Map<string,string[]>();
      for(const f of family){const names=byParent.get(f.parentId)??[];names.push(f.childName);byParent.set(f.parentId,names);}
      const result=buildDirectoryWindow(rows.map(p=>({...p,linkedChildren:byParent.get(p.id)})),filter);
      const images=await db.person.findMany({where:{tenantId:tenant,id:{in:result.rows.map(r=>r.id)}},select:{id:true,imageUrl:true}});
      return {result,bytes:Buffer.byteLength(JSON.stringify([rows,family,images]))};
    };
    const baseline=await full(),selection=await selectStructuredDirectoryPage(db,tenant,day,true,filter);
    const bounded=await actual(true,filter);
    expect(selection.ids).toEqual(baseline.result.rows.map(r=>r.id));
    expect(bounded.rows).toHaveLength(40);
    // The new exact path performs one raw statement; record its complete returned projection.
    const boundedBytes=Buffer.byteLength(JSON.stringify(selection));
    expect(selection.details.map(row=>row.id)).toEqual(selection.ids);
    expect(selection.details).toHaveLength(40);
    expect(boundedBytes).toBeLessThan(baseline.bytes/5);
    const b:number[]=[],c:number[]=[];
    for(let i=0;i<(realPostgres?20:5);i++){
      const oldRead=async()=>{const t=performance.now();await full();b.push(performance.now()-t);};
      const newRead=async()=>{const t=performance.now();await actual(true,filter);c.push(performance.now()-t);};
      if(i%2){await newRead();await oldRead();}else{await oldRead();await newRead();}
    }
    const p=(v:number[],q:number)=>[...v].sort((x,y)=>x-y)[Math.ceil(v.length*q)-1];
    console.log("SCE_DIRECTORY_STRUCTURED_SCALE",JSON.stringify({engine:realPostgres?"postgresql":"pglite",people:850,pairs:b.length,baselineBytes:baseline.bytes,boundedBytes,baselineP75:p(b,.75),candidateP75:p(c,.75),candidateP95:p(c,.95)}));
    if(realPostgres){
      // Capture the actual bound statement without a second code path. The
      // diagnostic is OUTSIDE the alternating timed sample and never changes
      // the pass/fail thresholds or includes member/contact values in logs.
      const captured=vi.fn().mockResolvedValue([selection]);
      await selectStructuredDirectoryPage({$queryRaw:captured} as unknown as Parameters<typeof selectStructuredDirectoryPage>[0],tenant,day,true,filter);
      const sql=captured.mock.calls[0][0] as Prisma.Sql;
      const explain=await db.$queryRaw<{ "QUERY PLAN": unknown }[]>(Prisma.sql`EXPLAIN (ANALYZE, FORMAT JSON) ${sql}`);
      const record=(explain[0]?.["QUERY PLAN"] as { "Planning Time"?:number; "Execution Time"?:number; Plan?:Record<string,unknown> }[]|undefined)?.[0];
      const nodes:{node:unknown;rows:unknown;loops:unknown;ms:unknown}[]=[];
      function visit(plan:Record<string,unknown>|undefined){
        if(!plan)return;
        nodes.push({node:plan["Node Type"],rows:plan["Actual Rows"],loops:plan["Actual Loops"],ms:plan["Actual Total Time"]});
        for(const child of (plan.Plans as Record<string,unknown>[]|undefined)??[])visit(child);
      }
      visit(record?.Plan);
      console.log("SCE_DIRECTORY_STRUCTURED_QUERY_PLAN",JSON.stringify({planningMs:record?.["Planning Time"],executionMs:record?.["Execution Time"],nodes}));
      expect(p(c,.75)).toBeLessThan(p(b,.75));expect(p(c,.95)).toBeLessThan(300);
    }
  },120_000);
});
