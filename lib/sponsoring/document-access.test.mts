import {beforeEach,expect,test,vi} from "vitest";
import {PERMISSIONS} from "@/lib/permissions/permissions";

const m=vi.hoisted(()=>({session:vi.fn(),route:vi.fn(),account:vi.fn()}));
vi.mock("server-only",()=>({}));
vi.mock("@/lib/auth/get-request-auth-session",()=>({getRequestAuthSession:m.session}));
vi.mock("@/lib/db/prisma",()=>({prisma:{user:{findFirst:m.account}}}));
vi.mock("./sponsor-route-access",()=>({requireSponsorRouteAccess:m.route}));
import {currentDocumentGrant,documentAccess} from "./document-access";

const access={tenant:{id:"fiction"},userId:"manager",canChangeSponsorStatus:true};
beforeEach(()=>{
  vi.resetAllMocks();
  m.route.mockResolvedValue(access);
  m.session.mockResolvedValue({user:{id:"manager"}});
  m.account.mockResolvedValue({id:"manager"});
});
test("route permission, active membership and a direct tenant management grant are all required",async()=>{
  m.route.mockResolvedValueOnce({...access,canChangeSponsorStatus:false});
  expect(await documentAccess()).toBeNull();
  expect(m.account).not.toHaveBeenCalled();
  m.account.mockResolvedValueOnce(null);
  expect(await documentAccess()).toBeNull();
  expect(await documentAccess()).toEqual(access);
  expect(m.account).toHaveBeenCalledWith({
    where:{id:"manager",isActive:true,
      tenantMemberships:{some:{tenantId:"fiction",isActive:true,tenant:{status:"ACTIVE"}}},
      userPermissionOverrides:{none:{tenantId:"fiction",effect:"DENY",
        permission:{scope:"TENANT",grantableByAdmin:true,key:{in:[PERMISSIONS.SPONSORING_MANAGE]}}}},
      userRoles:{some:{orgUnitId:null,scopeMode:null,tenantId:"fiction",role:{
        tenantId:"fiction",scope:"TENANT",isArchived:false,isTemplate:false,
        rolePermissions:{some:{permission:{scope:"TENANT",key:PERMISSIONS.SPONSORING_MANAGE}}}
      }}}
    },select:{id:true}
  });
});
test("missing, changed and impersonated actors cannot access documents",async()=>{
  for(const session of [null,{user:{id:"other"}},{user:{id:"manager",isImpersonating:true}},
    {user:{id:"manager",effectiveUserId:"other"}}]){
    m.session.mockResolvedValueOnce(session);
    expect(await documentAccess()).toBeNull();
  }
  expect(m.account).not.toHaveBeenCalled();
});
test("grant can expire within one request",async()=>{
  expect(await documentAccess()).toEqual(access);
  m.account.mockResolvedValue(null);
  expect(await currentDocumentGrant("fiction","manager")).toBe(false);
  expect(m.account).toHaveBeenCalledTimes(2);
});
