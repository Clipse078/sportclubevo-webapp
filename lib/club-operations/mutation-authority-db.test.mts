import {afterAll,beforeAll,expect,test,vi} from "vitest";
import {PrismaClient} from "@prisma/client";
import {PrismaPg} from "@prisma/adapter-pg";
import {Pool} from "pg";
import {accessMigratedDatabase} from "../../scripts/stage/access-memory.mjs";
import {assertSafeVerificationDatabase,assertVerificationMutationAuthorized} from "@/lib/test/safe-verification-database";
import {PERMISSIONS as P} from "@/lib/permissions/permissions";
vi.mock("server-only",()=>({}));
import {activeAdmin} from "./operation-roles";
import {currentOperationAuthority} from "./mutation-authority";

const physical=process.env.SCE_MATERIAL_AUTHORITY_PHYSICAL_DB==="true";
let fixture:{db:PrismaClient;close:()=>Promise<void>};
function physicalClient(){
  if(process.env.CI!=="true"||process.env.APP_ENV!=="local"||!physical)throw Error("Physical material authority runs only in isolated CI");
  assertVerificationMutationAuthorized();
  const url=assertSafeVerificationDatabase();
  if(new URL(url).hostname!=="127.0.0.1"||process.env.DATABASE_URL!==url||process.env.DIRECT_URL!==url)throw Error("Expected exact local verification database");
  const pool=new Pool({connectionString:url,max:1});
  const db=new PrismaClient({adapter:new PrismaPg(pool)});
  return {db,async close(){try{await db.$disconnect();}finally{await pool.end();}}};
}
beforeAll(async()=>{fixture=physical?physicalClient():await accessMigratedDatabase();
  if(physical){
    const rows=await fixture.db.$queryRaw<{version:string}[]>`SELECT version()`;
    expect(rows[0]?.version).toContain("PostgreSQL 16");
  }
},120000);
afterAll(async()=>{await fixture?.close();});

const tenantId="material-authority-own",foreignId="material-authority-foreign",userId="material-authority-operator";
const required={material:true,people:true,teams:true};
const variants=[
  ["live unscoped operator and board",true],
  ["inactive account",false],
  ["inactive membership",false],
  ["archived tenant",false],
  ["scoped operator role",false],
  ["archived role",false],
  ["explicit operator denial",false],
  ["no board authority",false],
  ["people role removed",false],
  ["foreign tenant with no operator role",false],
] as const;

for(const [variant,expected] of variants){
  test("database authority: "+variant,async()=>{
    const rollback=new Error("Dispose isolated authority fixture");
    try{
      await fixture.db.$transaction(async tx=>{
        await tx.tenant.createMany({data:[tenantId,foreignId].map(id=>({id,key:id,name:id,status:"ACTIVE"}))});
        await tx.user.create({data:{id:userId,email:userId+"@example.invalid",firstName:"Synthetic",lastName:"Operator",passwordHash:"not-a-real-password",isActive:true}});
        await tx.tenantMembership.createMany({data:[tenantId,foreignId].map(id=>({tenantId:id,userId,isActive:true}))});
        const role=await tx.role.create({data:{key:"material-authority-role",name:"Synthetic authority",scope:"TENANT",tenantId,canAccessVereinsleitung:true}});
        const unit=await tx.orgUnit.create({data:{tenantId,key:"material-authority-unit",name:"Synthetic authority unit"}});
        const permissions=[
          [P.USERS_MANAGE_MEMBERSHIPS,"USERS"],[P.PEOPLE_VIEW,"PEOPLE"],
          [P.TEAMS_VIEW,"TEAMS"],[P.TARGETS_MANAGE,"TARGETS"],
        ] as const;
        const ids=new Map<string,string>();
        for(const [key,module] of permissions){
          const permission=await tx.permission.upsert({where:{key},update:{},create:{key,name:key,module,scope:"TENANT",grantableByAdmin:true}});
          ids.set(key,permission.id);
          await tx.rolePermission.create({data:{roleId:role.id,permissionId:permission.id}});
        }
        const assignment=await tx.userRole.create({data:{tenantId,userId,roleId:role.id}});
        if(variant==="inactive account")await tx.user.update({where:{id:userId},data:{isActive:false}});
        if(variant==="inactive membership")await tx.tenantMembership.update({where:{tenantId_userId:{tenantId,userId}},data:{isActive:false}});
        if(variant==="archived tenant")await tx.tenant.update({where:{id:tenantId},data:{status:"ARCHIVED"}});
        if(variant==="scoped operator role")await tx.userRole.update({where:{id:assignment.id},data:{orgUnitId:unit.id,scopeMode:"THIS_ORG_UNIT"}});
        if(variant==="archived role")await tx.role.update({where:{id:role.id},data:{isArchived:true}});
        if(variant==="explicit operator denial")await tx.userPermissionOverride.create({data:{tenantId,userId,permissionId:ids.get(P.USERS_MANAGE_MEMBERSHIPS)!,effect:"DENY"}});
        if(variant==="no board authority")await tx.role.update({where:{id:role.id},data:{canAccessVereinsleitung:false}});
        if(variant==="people role removed")await tx.rolePermission.deleteMany({where:{roleId:role.id,permissionId:ids.get(P.PEOPLE_VIEW)!}});
        const target=variant==="foreign tenant with no operator role"?foreignId:tenantId;

        // Independently reproduce the previous two-look-up operator predicate;
        // do not use the new nested tenant query as its own oracle.
        const formerOperator=await tx.user.findFirst({where:{id:userId,...activeAdmin(target)},select:{id:true}});
        const formerTenant=formerOperator?await tx.tenant.findFirst({where:{id:target,status:"ACTIVE"},select:{key:true}}):null;
        const forms=await currentOperationAuthority(tx,target,userId);
        expect(forms).toBe(Boolean(formerTenant));
        const actual=await currentOperationAuthority(tx,target,userId,required);
        expect(actual).toBe(expected);
        throw rollback;
      },{timeout:20000});
    }catch(error){if(error!==rollback)throw error;}
  },30000);
}
