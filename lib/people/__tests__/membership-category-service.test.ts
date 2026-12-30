import { beforeEach, describe, expect, it, vi } from "vitest";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { mutateMembershipCategory, initializeMembershipCategories, listMembershipCategories, listMembershipCategoryUsage } from "../membership-category-service";
import { parseCategoryInput } from "../membership-category-policy";

const mocks = vi.hoisted(() => ({
  transaction: vi.fn(), tenant: vi.fn(), list: vi.fn(), usage: vi.fn(), find: vi.fn(), create: vi.fn(), update: vi.fn(),
  rights: vi.fn(), audit: vi.fn(),
}));
vi.mock("@/lib/db/prisma", () => ({ prisma: { $transaction: mocks.transaction, membershipCategory: { findMany: mocks.list }, personMembership: { groupBy: mocks.usage } } }));
vi.mock("@/lib/permissions/services/effective-permission-resolver", () => ({ readFreshRecordPermissions: mocks.rights }));
vi.mock("@/lib/audit/audit-record", () => ({ writeAuditRecord: mocks.audit }));

const version = "2026-12-27T16:38:00.000Z";
const row = { id: "category-a", name: "Passivmitglied", colorHex: "#626262", legacyType: "PASSIVE_MEMBER", archivedAt: null, updatedAt: new Date(version) };
const values = parseCategoryInput({ name: "Passivmitglied", colorHex: "#626262" })!;
const actor = { id: "fixture-admin", activeTenantId: "tenant-a" };
const create = { type: "create", values, legacyType: "PASSIVE_MEMBER" } as const;

beforeEach(() => {
  vi.clearAllMocks();
  mocks.transaction.mockImplementation(fn => fn({
    tenant: { findFirst: mocks.tenant },
    membershipCategory: { findFirst: mocks.find, create: mocks.create, update: mocks.update },
  }));
  mocks.tenant.mockResolvedValue({ id: "tenant-a", key: "alpha" });
  mocks.rights.mockResolvedValue({ tenant: [PERMISSIONS.USERS_MANAGE_MEMBERSHIPS, PERMISSIONS.PEOPLE_MANAGE, PERMISSIONS.ORG_MANAGE], platform: [] });
  mocks.find.mockResolvedValue(row);
  mocks.create.mockResolvedValue(row);
  mocks.update.mockResolvedValue(row);
  mocks.audit.mockResolvedValue(undefined);
});

describe("membership catalogue transaction guards", () => {
  it("lists only the requested tenant", async () => {
    mocks.list.mockResolvedValue([row]);
    expect(await listMembershipCategories("tenant-a")).toEqual([row]);
    expect(mocks.list).toHaveBeenCalledWith(expect.objectContaining({ where: { tenantId: "tenant-a" } }));
  });
  it("returns membership record counts only for the requested tenant, excluding legacy records without a category", async () => {
    mocks.usage.mockResolvedValue([{categoryId:"cat-a",_count:{_all:3}},{categoryId:null,_count:{_all:7}}]);
    expect(await listMembershipCategoryUsage("tenant-a")).toEqual({"cat-a":3});
    expect(mocks.usage).toHaveBeenCalledExactlyOnceWith({
      by:["categoryId"],where:{tenantId:"tenant-a",categoryId:{not:null}},_count:{_all:true},
    });
  });
  it("creates taxonomy only and audits it in the serializable transaction", async () => {
    expect(await mutateMembershipCategory("tenant-a", actor, create)).toEqual({ ok: true, category: row });
    expect(mocks.transaction).toHaveBeenCalledWith(expect.any(Function), { isolationLevel: "Serializable" });
    expect(mocks.create).toHaveBeenCalledWith(expect.objectContaining({ data: { tenantId: "tenant-a", ...values, legacyType: "PASSIVE_MEMBER" } }));
    expect(mocks.audit).toHaveBeenCalledWith(expect.any(Object), expect.objectContaining({ tenantId:"tenant-a", actorUserId:"fixture-admin", action:"MEMBERSHIP_CATEGORY_CREATE" }));
  });
  it.each([
    { tenant: [PERMISSIONS.USERS_MANAGE_MEMBERSHIPS, PERMISSIONS.ORG_MANAGE], platform: [PERMISSIONS.PEOPLE_MANAGE] },
    { tenant: [PERMISSIONS.PEOPLE_MANAGE, PERMISSIONS.ORG_MANAGE], platform: [] },
    null,
  ])("denies missing fresh tenant authority: %j", async rights => {
    mocks.rights.mockResolvedValue(rights);
    expect(await mutateMembershipCategory("tenant-a", actor, create)).toMatchObject({ ok:false, status:403 });
    expect(mocks.create).not.toHaveBeenCalled();
    expect(mocks.audit).not.toHaveBeenCalled();
  });
  it("denies impersonation and inactive tenant", async () => {
    expect(await mutateMembershipCategory("tenant-a", {...actor,isImpersonating:true}, create)).toMatchObject({status:403});
    mocks.tenant.mockResolvedValue(null);
    expect(await mutateMembershipCategory("tenant-a", actor, create)).toMatchObject({status:403});
    expect(mocks.create).not.toHaveBeenCalled();
  });
  it.each([
    { activeTenantId: "tenant-b" }, { activeTenantId: null },
    { actorUserId: "other" }, { effectiveUserId: "other" }, { id: undefined },
  ])("rejects non-own tenant context before any transaction: %j", async patch => {
    expect(await mutateMembershipCategory("tenant-a", { ...actor, ...patch }, create)).toMatchObject({ status: 403 });
    expect(mocks.transaction).not.toHaveBeenCalled();
    expect(mocks.audit).not.toHaveBeenCalled();
  });
  it("does not edit a foreign or missing category", async () => {
    mocks.find.mockResolvedValue(null);
    expect(await mutateMembershipCategory("tenant-a", actor, {type:"edit",id:"foreign",version,values})).toMatchObject({status:404});
    expect(mocks.find).toHaveBeenCalledWith(expect.objectContaining({where:{tenantId:"tenant-a",id:"foreign"}}));
    expect(mocks.update).not.toHaveBeenCalled();
  });
  it("rejects stale changes, archives without deleting, and restores", async () => {
    expect(await mutateMembershipCategory("tenant-a",actor,{type:"archive",id:row.id,version:"stale"})).toMatchObject({status:409});
    expect(mocks.update).not.toHaveBeenCalled();
    const archivedAt = new Date(version);
    mocks.update.mockResolvedValue({...row,archivedAt});
    expect(await mutateMembershipCategory("tenant-a",actor,{type:"archive",id:row.id,version})).toMatchObject({ok:true});
    expect(mocks.update).toHaveBeenCalledWith(expect.objectContaining({where:{tenantId_id:{tenantId:"tenant-a",id:row.id}},data:{archivedAt:expect.any(Date)}}));
    mocks.find.mockResolvedValue({...row, archivedAt});
    mocks.update.mockResolvedValue(row);
    expect(await mutateMembershipCategory("tenant-a",actor,{type:"restore",id:row.id,version})).toMatchObject({ok:true});
    expect(mocks.update).toHaveBeenLastCalledWith(expect.objectContaining({data:{archivedAt:null}}));
  });
});

it("maps direct adapter serialization conflicts to a safe catalogue 409", async () => {
  const conflict=Object.assign(new Error("TransactionWriteConflict", {cause:{kind:"TransactionWriteConflict",originalCode:"40001"}}),{name:"DriverAdapterError"});
  mocks.transaction.mockRejectedValueOnce(conflict);
  expect(await mutateMembershipCategory("tenant-a",actor,create)).toMatchObject({ok:false,status:409});
  mocks.transaction.mockRejectedValueOnce(conflict);
  expect(await initializeMembershipCategories("tenant-a",actor,[{name:"New type",colorHex:"#123456",legacyType:"OTHER"}])).toMatchObject({ok:false,status:409});
  expect(mocks.create).not.toHaveBeenCalled();
  expect(mocks.audit).not.toHaveBeenCalled();
});
