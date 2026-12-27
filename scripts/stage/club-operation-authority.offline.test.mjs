// Real canonical role rows in a disposable database. No application boot,
// delivery, private production data, or external database connection.
import {afterAll,beforeAll,expect,test,vi} from "vitest";
import {accessDatabase} from "./access-memory.mjs";
import {currentOperationAuthority} from "../../lib/club-operations/mutation-authority";
import {PERMISSIONS as P} from "../../lib/permissions/permissions";
vi.mock("server-only",()=>({}));
let fixture,db;
const keys=[P.USERS_MANAGE_MEMBERSHIPS,P.PEOPLE_VIEW,P.TEAMS_VIEW,P.TARGETS_MANAGE,P.MEETINGS_MANAGE];
const rights={material:true,teams:true,people:true};
const authority=(user,required=rights)=>currentOperationAuthority(db,"fictional",user,required);
beforeAll(async()=>{
 fixture=await accessDatabase();db=fixture.db;
 await db.tenant.createMany({data:["fictional","foreign"].map(id=>({id,key:id,name:"Fictional "+id}))});
 const ids=["operator","ordinary","unit","direct","no-workspace","foreign","inactive"];
 await db.user.createMany({data:ids.map(id=>({id,email:id+"@example.invalid",passwordHash:"!",firstName:"Fictional",lastName:id}))});
 await db.tenantMembership.createMany({data:ids.map(userId=>({userId,tenantId:userId==="foreign"?"foreign":"fictional",isActive:userId!=="inactive"}))});
 await db.permission.createMany({data:keys.map(key=>({id:key,key,name:key,module:"USERS",grantableByAdmin:true}))});
 await db.role.createMany({data:[
  {id:"operator",key:"operator",name:"Synthetic operator",scope:"TENANT",tenantId:"fictional",canAccessVereinsleitung:true},
  {id:"no-workspace",key:"no-workspace",name:"Synthetic forms operator",scope:"TENANT",tenantId:"fictional"},
  {id:"ordinary",key:"ordinary",name:"Synthetic view role",scope:"TENANT",tenantId:"fictional",canAccessVereinsleitung:true},
 ]});
 await db.rolePermission.createMany({data:[
  ...keys.map(permissionId=>({roleId:"operator",permissionId})),
  ...keys.map(permissionId=>({roleId:"no-workspace",permissionId})),
  {roleId:"ordinary",permissionId:P.TEAMS_VIEW},
 ]});
 await db.orgUnit.create({data:{id:"unit",tenantId:"fictional",key:"unit",name:"Fictional unit"}});
 await db.userRole.createMany({data:["operator","no-workspace","ordinary","unit","inactive"].map(userId=>({userId,
  roleId:["no-workspace","ordinary"].includes(userId)?userId:"operator",tenantId:"fictional",
  ...(userId==="unit"?{orgUnitId:"unit",scopeMode:"THIS_ORG_UNIT"}:{})
 }))});
 await db.userPermissionOverride.createMany({data:keys.map(permissionId=>({tenantId:"fictional",userId:"direct",permissionId,effect:"ALLOW"}))});
});
afterAll(async()=>fixture?.close());
test("only active unscoped operator authority qualifies; forms and material are separate",async()=>{
 expect(await authority("operator")).toBe(true);
 expect(await authority("no-workspace",{})).toBe(true);
 expect(await authority("no-workspace",{material:true})).toBe(false);
 for(const id of ["ordinary","unit","direct","foreign","inactive"])expect(await authority(id,{})).toBe(false);
});
test("individual denial wins over an inherited tenant role at mutation time",async()=>{
 await db.$transaction(async tx=>{
  expect(await currentOperationAuthority(tx,"fictional","operator",rights)).toBe(true);
  await tx.userPermissionOverride.create({data:{tenantId:"fictional",userId:"operator",permissionId:P.TEAMS_VIEW,effect:"DENY"}});
  expect(await currentOperationAuthority(tx,"fictional","operator",rights)).toBe(false);
  expect(await currentOperationAuthority(tx,"fictional","operator",{material:true,people:true})).toBe(true);
 });
 expect(await authority("operator")).toBe(false);
 expect(await authority("operator",{})).toBe(true);
});
