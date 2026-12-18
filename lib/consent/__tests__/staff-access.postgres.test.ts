import {randomUUID} from "node:crypto";
import {describe,it,expect} from "vitest";
import {PrismaClient} from "@prisma/client";
import {PrismaPg} from "@prisma/adapter-pg";
import {Pool} from "pg";
import {hashPassword} from "@/lib/auth/password";
import {authorizeCredentialsUser} from "@/lib/auth/credentials-authorize";
import {createEffectivePermissionResolver} from "@/lib/permissions/services/effective-permission-resolver";
import {authorizeConsentSessionWrite} from "../session-access";
import type {ConsentSessionAccessDependencies} from "../session-access";

const raw=process.env.CLUBCORNER_TEST_DATABASE_URL;
if(raw){
 const target=new URL(raw);
 if(!["postgresql:","postgres:"].includes(target.protocol)||!["localhost","127.0.0.1"].includes(target.hostname)||target.pathname!=="/clubcorner_test")throw Error("Disposable local clubcorner_test required");
}
describe.skipIf(!raw)("consent staff authorization on PostgreSQL",()=>{
 it("authenticates real credentials and rejects restricted, revoked, foreign and impersonated access",async()=>{
  const pool=new Pool({connectionString:raw,connectionTimeoutMillis:10000,max:2});
  const db=new PrismaClient({adapter:new PrismaPg(pool)});
  const prefix="sce-consent-test-"+randomUUID(),tenantId=prefix,foreign=prefix+"-foreign";
  const operator=prefix+"-operator",restricted=prefix+"-restricted",password=randomUUID();
  const permissionKeys=["people.view","people.contact.view","consent.link.issue","consent.evidence.verify"];
  const passwordHash=await hashPassword(password);
  const rollback=new Error("EXPECTED_STAFF_FIXTURE_ROLLBACK");
  try{
   let rolledBack=false;
   try{await db.$transaction(async tx=>{
    const client=tx as unknown as PrismaClient;
    await tx.tenant.createMany({data:[tenantId,foreign].map(id=>({id,key:id,name:"Synthetic staff acceptance",status:"ACTIVE"}))});
    await tx.user.createMany({data:[operator,restricted].map(id=>({id,email:id+"@example.invalid",passwordHash,firstName:"Synthetic",lastName:"Staff",tenantId}))});
    await tx.tenantMembership.createMany({data:[operator,restricted].map(id=>({id:id+"-membership",tenantId,userId:id}))});
    await tx.person.createMany({data:[operator,restricted].map(id=>({id:id+"-person",tenantId,userId:id,firstName:"Synthetic",lastName:"Staff"}))});
    await tx.role.createMany({data:[operator,restricted].map(id=>({id:id+"-role",key:id+"-role",name:"Synthetic staff",scope:"TENANT",tenantId}))});
    for(const key of permissionKeys){
     const permission=await tx.permission.upsert({where:{key},create:{key,name:key,module:"PEOPLE",scope:"TENANT"},update:{}});
     expect(permission.scope).toBe("TENANT");
     await tx.rolePermission.create({data:{roleId:operator+"-role",permissionId:permission.id}});
     if(key==="people.view")await tx.rolePermission.create({data:{roleId:restricted+"-role",permissionId:permission.id}});
    }
    await tx.userRole.createMany({data:[operator,restricted].map(id=>({userId:id,roleId:id+"-role",tenantId}))});
    const resolver=createEffectivePermissionResolver(client);
    const auth=await authorizeCredentialsUser(client,{email:operator+"@example.invalid",password});
    expect(auth.ok).toBe(true);if(!auth.ok)throw Error("Operator authentication failed");
    expect(auth.user.activeTenantId).toBe(tenantId);
    expect(auth.user.permissionKeys.slice().sort()).toEqual(permissionKeys.slice().sort());
    expect(auth.user.roleKeys).toEqual([operator+"-role"]);
    expect((await authorizeCredentialsUser(client,{email:operator+"@example.invalid",password:"wrong-"+password})).ok).toBe(false);
    const readOnly=await authorizeCredentialsUser(client,{email:restricted+"@example.invalid",password});
    expect(readOnly.ok).toBe(true);if(!readOnly.ok)throw Error("Restricted authentication failed");
    expect(readOnly.user.permissionKeys).toEqual(["people.view"]);
    const dependencies=(userId:string,active=tenantId,effectiveUserId=userId):ConsentSessionAccessDependencies=>({
     activeTenantId:async()=>active,
     resolvePermission:async(keys,tenant)=>(await resolver.hasPermission({userId,tenantId:tenant,permission:keys[0]}))?{kind:"granted",session:{user:{id:userId,effectiveUserId}}}:{kind:"forbidden"},
     loadActor:async(id,tenant)=>{
      if(!await tx.tenantMembership.findFirst({where:{userId:id,tenantId:tenant,isActive:true,user:{isActive:true},tenant:{status:"ACTIVE"}}}))return null;
      return (await tx.person.findFirst({where:{userId:id,tenantId:tenant,isActive:true},select:{id:true}}))?.id??null;
     },
    });
    expect(await authorizeConsentSessionWrite("ISSUE_LINK",tenantId,dependencies(operator))).toEqual({tenantId,actorPersonId:operator+"-person"});
    expect(await authorizeConsentSessionWrite("VERIFY_AUTHORITY",tenantId,dependencies(operator))).not.toBeNull();
    expect(await authorizeConsentSessionWrite("ISSUE_LINK",tenantId,dependencies(restricted))).toBeNull();
    expect(await resolver.hasPermission({userId:operator,tenantId:foreign,permission:"consent.link.issue"})).toBe(false);
    expect(await authorizeConsentSessionWrite("ISSUE_LINK",foreign,dependencies(operator,foreign))).toBeNull();
    expect(await authorizeConsentSessionWrite("ISSUE_LINK",tenantId,dependencies(operator,tenantId,restricted))).toBeNull();
    await tx.tenantMembership.update({where:{id:operator+"-membership"},data:{isActive:false}});
    expect(await authorizeConsentSessionWrite("ISSUE_LINK",tenantId,dependencies(operator))).toBeNull();
    expect(await resolver.hasPermission({userId:operator,tenantId,permission:"consent.link.issue"})).toBe(false);
    await tx.tenantMembership.update({where:{id:operator+"-membership"},data:{isActive:true}});
    await tx.user.update({where:{id:operator},data:{isActive:false}});
    expect((await authorizeCredentialsUser(client,{email:operator+"@example.invalid",password})).ok).toBe(false);
    expect(await authorizeConsentSessionWrite("ISSUE_LINK",tenantId,dependencies(operator))).toBeNull();
    throw rollback;
   },{maxWait:10000,timeout:45000});}catch(error){if(error!==rollback)throw error;rolledBack=true;}
   expect(rolledBack).toBe(true);
   expect(await db.user.count({where:{id:{in:[operator,restricted]}}})).toBe(0);
   expect(await db.tenant.count({where:{id:{in:[tenantId,foreign]}}})).toBe(0);
  }finally{await db.$disconnect();await pool.end();}
 },60000);
});
