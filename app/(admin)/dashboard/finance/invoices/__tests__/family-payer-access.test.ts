import { beforeEach, expect, it, vi } from "vitest";
import { familyPayers, confirmFamily } from "../family-actions";
import type { Household } from "@/lib/finance/invoicing/household";

const m=vi.hoisted(()=>({context:vi.fn(),contacts:vi.fn(),links:vi.fn(),transaction:vi.fn(),rights:vi.fn(),appearance:vi.fn()}));
vi.mock("@/lib/db/prisma",()=>({prisma:{guardianRelationship:{findMany:m.links},$transaction:m.transaction}}));
vi.mock("@/lib/finance/invoicing/access",()=>({invoiceContext:m.context}));
vi.mock("@/lib/finance/invoicing/appearance",()=>({invoiceAppearance:m.appearance}));
vi.mock("@/lib/finance/invoicing/service",()=>({authorize:vi.fn(),contacts:m.contacts,InvoiceError:Error}));
vi.mock("@/lib/permissions/services/effective-permission-resolver",()=>({readFreshRecordSources:m.rights}));
vi.mock("@/lib/finance/invoicing/pdf",()=>({renderClubInvoice:vi.fn()}));
const tenant={id:"tenant-a",key:"club"};
const ctx={tenantId:tenant.id,userId:"actor",permissionKeys:new Set(["finance.view","finance.admin","people.view","people.contact.view"])};
const keys=["member:child","member:adult"];
const guardianPerson={id:"adult",firstName:"Synthetic",lastName:"Adult",street:"Test",houseNumber:"1",postalCode:"4000",city:"Basel",country:"CH",email:"synthetic@example.test",imageUrl:null};
beforeEach(()=>{
  vi.clearAllMocks();
  m.context.mockResolvedValue({ctx,tenant});
  m.contacts.mockResolvedValue(keys.map(key=>({key})));
  m.links.mockResolvedValue([{childPersonId:"child",guardianPerson}]);
  m.appearance.mockResolvedValue({});
});
it("denies cross-tenant, missing or explicitly denied contact authority before looking up a named payer",async()=>{
  await expect(familyPayers("tenant-b",keys)).rejects.toThrow("Zugriff");
  m.context.mockResolvedValueOnce({tenant,ctx:{...ctx,permissionKeys:new Set(["finance.view","finance.admin","people.view"])}});
  await expect(familyPayers(tenant.id,keys)).rejects.toThrow("Zugriff");
  m.context.mockResolvedValueOnce({tenant,ctx:{...ctx,deniedPermissionKeys:new Set(["people.contact.view"])}});
  await expect(familyPayers(tenant.id,keys)).rejects.toThrow("Zugriff");
  expect(m.contacts).not.toHaveBeenCalled();
  expect(m.links).not.toHaveBeenCalled();
});
it("deduplicates the payer, verifies selected active membership contacts and scopes both relationship ends",async()=>{
  expect(await familyPayers(tenant.id,["member:child","member:child"])).toEqual([]);
  expect(m.contacts).not.toHaveBeenCalled();
  m.contacts.mockResolvedValueOnce([{key:"member:child"}]);
  expect(await familyPayers(tenant.id,keys)).toEqual([]);
  expect(m.links).not.toHaveBeenCalled();
  m.links.mockResolvedValueOnce([{childPersonId:"child",guardianPerson},{childPersonId:"child",guardianPerson}]);
  expect(await familyPayers(tenant.id,keys)).toMatchObject([{id:"adult",eligible:keys}]);
  expect(m.links).toHaveBeenCalledWith({where:{tenantId:tenant.id,childPersonId:{in:["child","adult"]},childPerson:{tenantId:tenant.id,isActive:true},guardianPerson:{tenantId:tenant.id,isActive:true}},select:expect.anything()});
});
it("does not disclose the fetched payer after authority is revoked",async()=>{
  m.context.mockResolvedValueOnce({ctx,tenant}).mockResolvedValueOnce({tenant,ctx:{...ctx,deniedPermissionKeys:new Set(["people.contact.view"])}});
  await expect(familyPayers(tenant.id,keys)).rejects.toThrow("Zugriff");
  expect(m.links).toHaveBeenCalledTimes(1);
});
it("rechecks contact authority inside the serializable confirmation before reading or writing billing records",async()=>{
  const input:Household={season:"2026/27",guardian:"adult",mode:"Gemeinsam",from:2,percent:10,later:10,fixed:0,cap:0,due:"2099-01-01",members:[{key:"member:child",tariff:"Test",role:"count"}]};
  const tx={$queryRaw:vi.fn(),guardianRelationship:{findMany:m.links}};
  m.rights.mockResolvedValue({tenant:[...ctx.permissionKeys],platform:[],denied:new Set(["people.contact.view"])});
  m.transaction.mockImplementation(async (fn:(x:typeof tx)=>Promise<unknown>)=>fn(tx));
  expect(await confirmFamily(tenant.id,input,"review")).toEqual({error:"Zugriff fehlt"});
  expect(m.transaction).toHaveBeenCalledWith(expect.any(Function),{timeout:30000,isolationLevel:"Serializable"});
  expect(m.rights).toHaveBeenCalledWith(tx,{tenantId:tenant.id,tenantKey:tenant.key,userId:ctx.userId});
  expect(m.contacts).not.toHaveBeenCalled();
  expect(m.links).not.toHaveBeenCalled();
});
