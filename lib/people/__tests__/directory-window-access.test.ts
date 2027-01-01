import { beforeEach,describe,expect,it,vi } from "vitest";
import { readPeopleDirectoryPage } from "@/app/(admin)/dashboard/persons/directory-actions";
import { initialDirectoryFilter } from "../directory-window";
import { PERMISSIONS } from "@/lib/permissions/permissions";

const {tenantId,tenant,permission,read}=vi.hoisted(()=>({tenantId:vi.fn(),tenant:vi.fn(),permission:vi.fn(),read:vi.fn()}));
vi.mock("@/lib/tenants/active-tenant",()=>({getActiveTenantId:tenantId,getActiveTenant:tenant}));
vi.mock("@/lib/permissions/resolve-request-any-permission",()=>({resolveRequestAnyPermission:permission}));
vi.mock("../directory-window-reader",()=>({readPersonDirectoryWindow:read}));

describe("directory window action access",()=>{
  beforeEach(()=>{
    vi.resetAllMocks();tenantId.mockResolvedValue("club-a");tenant.mockResolvedValue({id:"club-a",timezone:"Europe/Zurich"});
    permission.mockImplementation(async(keys:string[])=>({kind:keys.includes(PERMISSIONS.PEOPLE_VIEW)?"granted":"forbidden"}));
    read.mockResolvedValue({rows:[],page:0,pages:1,total:0,allCount:0,statusCount:0,assignedCount:0});
  });
  it("derives tenant and denies contact search regardless of client-supplied claims",async()=>{
    expect(await readPeopleDirectoryPage({...initialDirectoryFilter(),tenantId:"club-b",includeContact:true})).toMatchObject({ok:true});
    expect(read).toHaveBeenCalledWith("club-a",expect.any(String),false,initialDirectoryFilter());
  });
  it("uses contact permission only after both existing grants",async()=>{
    permission.mockResolvedValue({kind:"granted"});
    await readPeopleDirectoryPage(initialDirectoryFilter());
    expect(read).toHaveBeenCalledWith("club-a",expect.any(String),true,initialDirectoryFilter());
  });
  it("does not read on forbidden, absent, or mismatched tenant",async()=>{
    permission.mockResolvedValue({kind:"forbidden"});
    expect(await readPeopleDirectoryPage(initialDirectoryFilter())).toEqual({ok:false});
    tenantId.mockResolvedValue(null);expect(await readPeopleDirectoryPage(initialDirectoryFilter())).toEqual({ok:false});
    tenantId.mockResolvedValue("club-b");permission.mockResolvedValue({kind:"granted"});
    expect(await readPeopleDirectoryPage(initialDirectoryFilter())).toEqual({ok:false});
    expect(read).not.toHaveBeenCalled();
  });
  it("rejects malformed input before touching tenant data",async()=>{
    expect(await readPeopleDirectoryPage({...initialDirectoryFilter(),page:-1})).toEqual({ok:false});
    expect(tenantId).not.toHaveBeenCalled();expect(read).not.toHaveBeenCalled();
  });
});
