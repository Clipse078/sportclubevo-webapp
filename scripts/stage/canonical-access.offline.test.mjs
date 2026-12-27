// In-memory synthetic verification of the actual three-role and scope resolvers.
// Never touches a configured database or a user's account.
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { accessDatabase } from "./access-memory.mjs";
import { isTenantClubAdmin } from "../../lib/roles/is-tenant-club-admin";
import { userHasVereinsleitungWorkspaceAccess } from "../../lib/permissions/vereinsleitung-workspace-access";
import { isPlatformSuperAdmin, isUsablePlatformSuperAdmin } from "../../lib/security/platform-superadmin";
import { EffectivePermissionResolver, readPermissionBatch } from "../../lib/permissions/services/effective-permission-resolver";
import { OrgUnitPermissionResolver } from "../../lib/permissions/services/org-unit-permission-resolver";
import { readAccessMatrixOperator } from "../../lib/permissions/access-matrix-operator";
import { PERMISSIONS as P } from "../../lib/permissions/permissions";

const fixture=vi.hoisted(()=>({db:null}));
vi.mock("server-only",()=>({}));
vi.mock("@/lib/db/prisma",()=>({get prisma(){return fixture.db;}}));
let memory,db,scoped,effective;
const club="synthetic-club",foreign="other-club";
const context=userId=>({tenantId:club,tenantKey:club,userId});
const canUnit=(userId,orgUnitId)=>scoped.hasPermissionInOrgUnit({userId,tenantId:club,orgUnitId,permission:P.TRAININGS_VIEW});
const held=userId=>effective.getEffectivePermissions({userId,tenantId:club});

beforeAll(async()=>{
 memory=await accessDatabase();db=fixture.db=memory.db;
 scoped=new OrgUnitPermissionResolver(db);effective=new EffectivePermissionResolver(db);
 await db.tenant.createMany({data:[club,foreign].map(id=>({id,key:id,name:"Fiktiver Verein"}))});
 const ids=["admin","scoped-admin","staff","platform","template","legacy"];
 await db.user.createMany({data:ids.map(id=>({id,email:id+"@example.invalid",firstName:"Test",lastName:id,passwordHash:"!",isActive:true}))});
 await db.tenantMembership.createMany({data:ids.map(userId=>({userId,tenantId:club}))});
 await db.orgUnit.createMany({data:[
  {id:"root",key:"root",name:"Fiktive Abteilung",tenantId:club},
  {id:"child",key:"child",name:"Fiktives Team",tenantId:club,parentId:"root"},
  {id:"sibling",key:"sibling",name:"Andere Einheit",tenantId:club},
  {id:"foreign",key:"foreign",name:"Fremde Einheit",tenantId:foreign},
 ]});
 await db.role.createMany({data:[
  {id:"admin-role",key:"club_admin__"+club,name:"Tenant Admin",scope:"TENANT",tenantId:club,isSystem:true},
  {id:"staff-role",key:"synthetic-staff",name:"Fiktive Funktion",scope:"TENANT",tenantId:club},
  {id:"tenant-template",key:"synthetic-template",name:"Fiktive Vorlage",scope:"TENANT",tenantId:club,isTemplate:true},
  {id:"platform-role",key:"super_admin",name:"SCE Superadmin",scope:"PLATFORM",isSystem:true},
  {id:"platform-template",key:"synthetic-platform-template",name:"Fiktive Plattformvorlage",scope:"PLATFORM",isTemplate:true},
  {id:"legacy-role",key:"legacy-vl",name:"Fiktive Bestandsfunktion",scope:"TENANT",tenantId:club,canAccessVereinsleitung:true},
 ]});
 await db.permission.createMany({data:[
  {id:P.TRAININGS_VIEW,key:P.TRAININGS_VIEW,name:"Read",module:"TEAMS",scope:"TENANT"},
  {id:P.USERS_VIEW,key:P.USERS_VIEW,name:"Users",module:"USERS",scope:"TENANT"},
  {id:P.USERS_MANAGE_MEMBERSHIPS,key:P.USERS_MANAGE_MEMBERSHIPS,name:"Memberships",module:"USERS",scope:"TENANT"},
  {id:P.USERS_MANAGE,key:P.USERS_MANAGE,name:"Platform users",module:"USERS",scope:"PLATFORM"},
 ]});
 await db.rolePermission.createMany({data:[
  ...[P.TRAININGS_VIEW,P.USERS_VIEW,P.USERS_MANAGE_MEMBERSHIPS].map(permissionId=>({roleId:"admin-role",permissionId})),
  ...["staff-role","tenant-template"].map(roleId=>({roleId,permissionId:P.TRAININGS_VIEW})),
  ...["platform-role","platform-template"].map(roleId=>({roleId,permissionId:P.USERS_MANAGE})),
 ]});
 await db.userRole.createMany({data:[
  {userId:"admin",roleId:"admin-role",tenantId:club},
  {userId:"scoped-admin",roleId:"admin-role",tenantId:club,orgUnitId:"root",scopeMode:"THIS_ORG_UNIT"},
  {id:"staff-scope",userId:"staff",roleId:"staff-role",tenantId:club,orgUnitId:"root",scopeMode:"THIS_ORG_UNIT_AND_DESCENDANTS"},
  {userId:"platform",roleId:"platform-role"},
  {userId:"template",roleId:"tenant-template",tenantId:club},
  {userId:"template",roleId:"platform-template"},
  {userId:"template",roleId:"platform-role",orgUnitId:"root",scopeMode:"THIS_ORG_UNIT"},
  {id:"legacy-scope",userId:"legacy",roleId:"legacy-role",tenantId:club,orgUnitId:"root",scopeMode:"THIS_ORG_UNIT"},
 ]});
});
afterAll(async()=>memory?.close());

test("only exact active tenant administrators open the workspace and rights editor",async()=>{
 expect(await isTenantClubAdmin("admin",club,club)).toBe(true);
 expect(await userHasVereinsleitungWorkspaceAccess("admin",club)).toBe(true);
 expect(await readAccessMatrixOperator(db,context("admin"))).not.toBeNull();
 for(const id of ["scoped-admin","staff","template"]){
  expect(await isTenantClubAdmin(id,club,club)).toBe(false);
  expect(await userHasVereinsleitungWorkspaceAccess(id,club)).toBe(false);
  expect(await readAccessMatrixOperator(db,context(id))).toBeNull();
 }
 expect(await isTenantClubAdmin("admin",foreign,club)).toBe(false);
 expect(await isTenantClubAdmin("admin",club,"wrong-key")).toBe(false);
 for(const patch of [{isArchived:true},{isTemplate:true},{isSystem:false}]){
  await db.role.update({where:{id:"admin-role"},data:patch});
  expect(await readAccessMatrixOperator(db,context("admin"))).toBeNull();
  expect(await isTenantClubAdmin("admin",club,club)).toBe(false);
  await db.role.update({where:{id:"admin-role"},data:{isArchived:false,isTemplate:false,isSystem:true}});
 }
 const membershipKey={tenantId_userId:{tenantId:club,userId:"admin"}};
 await db.tenantMembership.update({where:membershipKey,data:{isActive:false}});
 expect(await readAccessMatrixOperator(db,context("admin"))).toBeNull();
 expect(await userHasVereinsleitungWorkspaceAccess("admin",club)).toBe(false);
 await db.tenantMembership.update({where:membershipKey,data:{isActive:true}});
 await db.tenant.update({where:{id:club},data:{status:"INACTIVE"}});
 expect(await readAccessMatrixOperator(db,context("admin"))).toBeNull();
 expect(await isTenantClubAdmin("admin",club,club)).toBe(false);
 await db.tenant.update({where:{id:club},data:{status:"ACTIVE"}});
 expect(await readAccessMatrixOperator(db,context("admin"))).not.toBeNull();
 await db.userPermissionOverride.create({data:{userId:"admin",tenantId:club,permissionId:P.USERS_MANAGE_MEMBERSHIPS,effect:"DENY"}});
 expect(await readAccessMatrixOperator(db,context("admin"))).toBeNull();
});

test("existing unscoped workspace functions remain independent of system-admin roles",async()=>{
 expect(await userHasVereinsleitungWorkspaceAccess("legacy",club)).toBe(false);
 await db.userRole.update({where:{id:"legacy-scope"},data:{orgUnitId:null,scopeMode:null}});
 expect(await userHasVereinsleitungWorkspaceAccess("legacy",club)).toBe(true);
 expect(await readAccessMatrixOperator(db,context("legacy"))).toBeNull();
 await db.role.update({where:{id:"legacy-role"},data:{isTemplate:true}});
 expect(await userHasVereinsleitungWorkspaceAccess("legacy",club)).toBe(false);
});

test("platform identity remains protected but loses live authority when disabled; malformed templates never grant",async()=>{
 expect(await held("template")).toEqual({platform:[],tenant:[]});
 expect((await readPermissionBatch(db,club,["template"])).get("template")).toEqual({platform:[],tenant:[]});
 expect(await canUnit("template","root")).toBe(false);
 expect(await isUsablePlatformSuperAdmin(db,"platform")).toBe(true);
 expect(await readAccessMatrixOperator(db,context("platform"))).not.toBeNull();
 expect(await userHasVereinsleitungWorkspaceAccess("platform",foreign)).toBe(true);
 await db.tenant.update({where:{id:foreign},data:{status:"INACTIVE"}});
 expect(await userHasVereinsleitungWorkspaceAccess("platform",foreign)).toBe(false);
 await db.user.update({where:{id:"platform"},data:{isActive:false}});
 expect(await isPlatformSuperAdmin(db,"platform")).toBe(true);
 expect(await isUsablePlatformSuperAdmin(db,"platform")).toBe(false);
 expect(await readAccessMatrixOperator(db,context("platform"))).toBeNull();
 expect((await held("platform")).platform).toEqual([]);
 await db.tenant.update({where:{id:foreign},data:{status:"ACTIVE"}});
});

test("scoped descendant access never leaks to tenant or sibling; DENY, ALLOW and invalid ancestors are enforced",async()=>{
 expect(await canUnit("staff","root")).toBe(true);
 expect(await canUnit("staff","child")).toBe(true);
 expect(await canUnit("staff","sibling")).toBe(false);
 expect(await canUnit("staff","foreign")).toBe(false);
 expect((await held("staff")).tenant).not.toContain(P.TRAININGS_VIEW);
 const override=await db.userPermissionOverride.create({data:{userId:"staff",tenantId:club,permissionId:P.TRAININGS_VIEW,effect:"DENY"}});
 expect(await canUnit("staff","root")).toBe(false);
 expect(await canUnit("staff","child")).toBe(false);
 await db.userPermissionOverride.update({where:{id:override.id},data:{effect:"ALLOW"}});
 expect(await canUnit("staff","sibling")).toBe(true);
 expect(await canUnit("staff","foreign")).toBe(false);
 expect(await canUnit("staff","nonexistent")).toBe(false);
 expect((await held("staff")).tenant).toContain(P.TRAININGS_VIEW);
 await db.orgUnit.update({where:{id:"root"},data:{archivedAt:new Date()}});
 expect(await canUnit("staff","child")).toBe(false);
 await db.orgUnit.update({where:{id:"root"},data:{archivedAt:null}});
 await db.orgUnit.update({where:{id:"child"},data:{parentId:"foreign"}});
 expect(await canUnit("staff","child")).toBe(false);
});
