// Disposable schema-only authorization tests; no worker, invitation, queue or transport.
import {afterAll,beforeAll,expect,test} from "vitest";
import {accessDatabase} from "./access-memory.mjs";
import {loadConsentDispatchOperator} from "../../lib/consent/dispatch-operator-access";
import {PERMISSIONS as P} from "../../lib/permissions/permissions";
let fixture,db;
const keys=[P.CONSENT_LINK_ISSUE,P.PEOPLE_CONTACT_VIEW,P.PEOPLE_VIEW];
const owner=id=>({tenantId:"a",actor:"person-"+id,operatorId:id});
beforeAll(async()=>{
 fixture=await accessDatabase(); db=fixture.db;
 await db.tenant.createMany({data:["a","b"].map(id=>({id,key:id,name:"Fictional "+id}))});
 const ids=["valid","scoped","inactive","foreign","denied"];
 await db.user.createMany({data:ids.map(id=>({id,email:id+"@example.invalid",firstName:"Fictional",lastName:"Operator",passwordHash:"!"}))});
 await db.person.createMany({data:ids.map(id=>({id:"person-"+id,tenantId:id==="foreign"?"b":"a",userId:id,firstName:"Fictional",lastName:"Operator"}))});
 await db.tenantMembership.createMany({data:ids.map(userId=>({userId,tenantId:userId==="foreign"?"b":"a",isActive:userId!=="inactive"}))});
 await db.permission.createMany({data:keys.map(key=>({id:key,key,name:key,module:"PEOPLE",grantableByAdmin:true}))});
 await db.role.create({data:{id:"role-a",key:"role-a",name:"Fictional grant",scope:"TENANT",tenantId:"a"}});
 await db.rolePermission.createMany({data:keys.map(permissionId=>({roleId:"role-a",permissionId}))});
 await db.orgUnit.create({data:{id:"unit",tenantId:"a",key:"unit",name:"Fictional unit"}});
 await db.userRole.createMany({data:["valid","inactive","denied","scoped"].map(userId=>({userId,roleId:"role-a",tenantId:"a",...(userId==="scoped"?{orgUnitId:"unit",scopeMode:"THIS_ORG_UNIT"}:{})}))});
 await db.userPermissionOverride.create({data:{tenantId:"a",userId:"denied",permissionId:P.PEOPLE_CONTACT_VIEW,effect:"DENY"}});
});
afterAll(async()=>fixture?.close());
test("only exact active tenantwide operator with all current rights passes",async()=>{
 expect(await loadConsentDispatchOperator(db,owner("valid"))).toMatchObject({id:"valid"});
 for(const id of ["scoped","inactive","foreign","denied"])expect(await loadConsentDispatchOperator(db,owner(id))).toBeNull();
 expect(await loadConsentDispatchOperator(db,{...owner("valid"),operatorId:"denied"})).toBeNull();
});
test("revocation and membership deactivation are observed by the next read",async()=>{
 expect(await loadConsentDispatchOperator(db,owner("valid"))).not.toBeNull();
 await db.userPermissionOverride.create({data:{tenantId:"a",userId:"valid",permissionId:P.CONSENT_LINK_ISSUE,effect:"DENY"}});
 expect(await loadConsentDispatchOperator(db,owner("valid"))).toBeNull();
 await db.tenantMembership.updateMany({where:{tenantId:"a",userId:"valid"},data:{isActive:false}});
 expect(await loadConsentDispatchOperator(db,owner("valid"))).toBeNull();
});

test("signed-in consent permission is separate from worker criteria and checked in mutation snapshot",async()=>{
 const {loadConsentSessionActor}=await import("../../lib/consent/session-record-access");
 const user={id:"valid"};
 // Set the exact inactive/denied fixture independent of earlier test order.
 await db.tenantMembership.updateMany({where:{tenantId:"a",userId:"valid"},data:{isActive:false}});
 const denial=await db.userPermissionOverride.findFirst({where:{tenantId:"a",userId:"valid",permissionId:P.CONSENT_LINK_ISSUE}});
 if(!denial)await db.userPermissionOverride.create({data:{tenantId:"a",userId:"valid",permissionId:P.CONSENT_LINK_ISSUE,effect:"DENY"}});
 expect(await loadConsentSessionActor(db,"a",user,[P.PEOPLE_VIEW])).toBeNull();
 await db.tenantMembership.updateMany({where:{tenantId:"a",userId:"valid"},data:{isActive:true}});
 expect(await loadConsentSessionActor(db,"a",user,[P.PEOPLE_VIEW])).toEqual({tenantId:"a",actorPersonId:"person-valid"});
 expect(await loadConsentSessionActor(db,"a",user,[P.CONSENT_LINK_ISSUE])).toBeNull();
 expect(await loadConsentSessionActor(db,"a",{id:"scoped"},[P.PEOPLE_VIEW])).toBeNull();
 expect(await loadConsentSessionActor(db,"b",user,[P.PEOPLE_VIEW])).toBeNull();
 expect(await loadConsentSessionActor(db,"a",{...user,isImpersonating:true},[P.PEOPLE_VIEW])).toBeNull();
 await db.$transaction(async tx=>{
  expect(await loadConsentSessionActor(tx,"a",user,[P.PEOPLE_VIEW])).not.toBeNull();
  await tx.userPermissionOverride.create({data:{tenantId:"a",userId:"valid",permissionId:P.PEOPLE_VIEW,effect:"DENY"}});
  expect(await loadConsentSessionActor(tx,"a",user,[P.PEOPLE_VIEW])).toBeNull();
 });
});

test("real transaction does not reach admin mutation callback once the exact worker account is revoked",async()=>{
 const {withDispatchAdminAuthority}=await import("../../lib/consent/dispatch-admin-transaction");
 const {loadConsentSessionActor}=await import("../../lib/consent/session-record-access");
 const userId="admin-transaction",personId="person-"+userId;
 await db.user.create({data:{id:userId,email:userId+"@example.invalid",firstName:"Synthetic",lastName:"Operator",passwordHash:"!"}});
 await db.tenantMembership.create({data:{tenantId:"a",userId}});
 await db.person.create({data:{id:personId,tenantId:"a",userId,firstName:"Synthetic",lastName:"Operator"}});
 await db.userRole.create({data:{userId,roleId:"role-a",tenantId:"a"}});
 const access={tenantId:"a",actorPersonId:personId};
 const authorize=(_operation,tx)=>loadConsentSessionActor(tx??db,"a",{id:userId},keys);
 const deps={db,authorize,authorizeInTransaction:authorize};
 let reached=0;
 expect(await withDispatchAdminAuthority(deps,access,userId,async(tx,owner)=>{
  reached++;
  expect(await loadConsentDispatchOperator(tx,owner)).toMatchObject({id:userId});
  return "fixture only";
 })).toBe("fixture only");
 await expect(withDispatchAdminAuthority({...deps,authorizeInTransaction:async(_operation,tx)=>{
  // Simulate current-session authorization changing inside the transaction;
  // the denial is rolled back with the denied operation.
  await tx.userPermissionOverride.create({data:{tenantId:"a",userId,permissionId:P.CONSENT_LINK_ISSUE,effect:"DENY"}});
  return access;
 }},access,userId,async()=>{reached++;})).rejects.toThrow("Dispatch operator changed");
 expect(reached).toBe(1);
});
