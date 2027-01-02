import {beforeEach,expect,test,vi} from "vitest";
import type {Prisma} from "@prisma/client";

const mocks=vi.hoisted(()=>({
  operator:vi.fn(),tenant:vi.fn(),fresh:vi.fn(),board:vi.fn(),
}));
vi.mock("server-only",()=>({}));
vi.mock("@/lib/permissions/services/effective-permission-resolver",()=>({readFreshRecordSources:mocks.fresh}));
import {currentOperationAuthority} from "./mutation-authority";
import {PERMISSIONS as P} from "@/lib/permissions/permissions";
import {VEREINSLEITUNG_DEMO_PERMISSIONS} from "@/lib/nav/vereinsleitung-access";

const tenantId="club-a",userId="operator-a",tenantKey="club-a-key";
type Db=Parameters<typeof currentOperationAuthority>[0];
const db={user:{findFirst:mocks.operator},tenant:{findFirst:mocks.tenant},userRole:{findFirst:mocks.board},
  tenantMembership:{},userPermissionOverride:{}} as unknown as Db;
const required={material:true,people:true,teams:true};
const management=VEREINSLEITUNG_DEMO_PERMISSIONS[0];
const rights=()=>({
  platform:[],tenant:[P.PEOPLE_VIEW,P.TEAMS_VIEW,management],
  inherited:new Set([P.PEOPLE_VIEW,P.TEAMS_VIEW,management]),
  denied:new Set<string>(),legacyDomainAdmin:false,
});
const operatorWhere={
  id:userId,isActive:true,
  tenantMemberships:{some:{tenantId,isActive:true,tenant:{status:"ACTIVE"}}},
  userPermissionOverrides:{none:{tenantId,effect:"DENY",
    permission:{scope:"TENANT",grantableByAdmin:true,key:{in:[P.USERS_MANAGE_MEMBERSHIPS]}}}},
  userRoles:{some:{tenantId,orgUnitId:null,scopeMode:null,
    role:{tenantId,scope:"TENANT",isArchived:false,isTemplate:false,
      rolePermissions:{some:{permission:{scope:"TENANT",key:P.USERS_MANAGE_MEMBERSHIPS}}}}}},
} satisfies Prisma.UserWhereInput;
beforeEach(()=>{
  vi.resetAllMocks();
  mocks.operator.mockResolvedValue({id:userId});
  mocks.tenant.mockResolvedValue({key:tenantKey});
  mocks.fresh.mockResolvedValue(rights());
  mocks.board.mockResolvedValue({id:"board"});
});

test("forms-only path retains the original operator gate and performs no extra role reads",async()=>{
  expect(await currentOperationAuthority(db,tenantId,userId)).toBe(true);
  expect(mocks.operator).toHaveBeenCalledExactlyOnceWith({where:operatorWhere,select:{id:true}});
  expect(mocks.tenant).not.toHaveBeenCalled();
  expect(mocks.fresh).not.toHaveBeenCalled();
  mocks.operator.mockResolvedValueOnce(null);
  expect(await currentOperationAuthority(db,tenantId,userId)).toBe(false);
});

test("required material authority reads exact active tenant and original operator filter once",async()=>{
  expect(await currentOperationAuthority(db,tenantId,userId,required)).toBe(true);
  expect(mocks.operator).not.toHaveBeenCalled();
  expect(mocks.tenant).toHaveBeenCalledExactlyOnceWith({where:{
    id:tenantId,status:"ACTIVE",
    tenantMemberships:{some:{userId,isActive:true,user:operatorWhere}},
  },select:{key:true}});
  expect(mocks.fresh).toHaveBeenCalledExactlyOnceWith(db,{tenantId,tenantKey,userId});
  expect(mocks.board).toHaveBeenCalledExactlyOnceWith({where:{
    userId,orgUnitId:null,scopeMode:null,user:{isActive:true},
    role:{isArchived:false,isTemplate:false,canAccessVereinsleitung:true},
    OR:[{tenantId:null,role:{scope:"PLATFORM",tenantId:null}},{tenantId,role:{scope:"TENANT",tenantId}}],
  },select:{id:true}});
});

test("missing active tenant, membership, explicit operator role or operator denial stops before rights reads",async()=>{
  mocks.tenant.mockResolvedValueOnce(null);
  expect(await currentOperationAuthority(db,tenantId,userId,required)).toBe(false);
  expect(mocks.fresh).not.toHaveBeenCalled();
  expect(mocks.board).not.toHaveBeenCalled();
});

test("membership revoked before fresh rights snapshot still denies",async()=>{
  mocks.fresh.mockResolvedValueOnce(null);
  expect(await currentOperationAuthority(db,tenantId,userId,required)).toBe(false);
  expect(mocks.board).not.toHaveBeenCalled();
});

test("individual allow cannot replace inherited people or team role; explicit denial wins",async()=>{
  for(const key of [P.PEOPLE_VIEW,P.TEAMS_VIEW]){
    const missing=rights();missing.inherited.delete(key);
    mocks.fresh.mockResolvedValueOnce(missing);
    expect(await currentOperationAuthority(db,tenantId,userId,required)).toBe(false);
    const denied=rights();denied.denied.add(key);
    mocks.fresh.mockResolvedValueOnce(denied);
    expect(await currentOperationAuthority(db,tenantId,userId,required)).toBe(false);
  }
  expect(mocks.board).not.toHaveBeenCalled();
});

test("board flag does not replace the separate management permission",async()=>{
  const denied=rights();denied.denied.add(management);
  mocks.fresh.mockResolvedValueOnce(denied);
  expect(await currentOperationAuthority(db,tenantId,userId,required)).toBe(false);
  expect(mocks.board).not.toHaveBeenCalled();
});

test("non-admin requires the live board assignment; domain admin still requires all other gates",async()=>{
  mocks.board.mockResolvedValueOnce(null);
  expect(await currentOperationAuthority(db,tenantId,userId,required)).toBe(false);
  mocks.board.mockClear();
  mocks.fresh.mockResolvedValueOnce({...rights(),legacyDomainAdmin:true});
  expect(await currentOperationAuthority(db,tenantId,userId,required)).toBe(true);
  expect(mocks.board).not.toHaveBeenCalled();
  mocks.fresh.mockResolvedValueOnce({...rights(),legacyDomainAdmin:true,denied:new Set([P.TEAMS_VIEW])});
  expect(await currentOperationAuthority(db,tenantId,userId,required)).toBe(false);
});
