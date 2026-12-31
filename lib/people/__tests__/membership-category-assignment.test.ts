import { beforeEach, describe, expect, it, vi } from "vitest";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { MEMBERSHIP_CATEGORY_MANAGE_PERMISSIONS } from "../membership-category-access";
import { createCategorizedMembership, updateCategorizedMembership } from "../membership-service";

const m = vi.hoisted(() => ({ tx:vi.fn(), tenant:vi.fn(), rights:vi.fn(), person:vi.fn(), category:vi.fn(), find:vi.fn(), overlap:vi.fn(), create:vi.fn(), update:vi.fn(), audit:vi.fn() }));
vi.mock("@/lib/db/prisma", () => ({ prisma:{ $transaction:m.tx } }));
vi.mock("@/lib/permissions/services/effective-permission-resolver", () => ({readFreshRecordPermissions:m.rights}));
vi.mock("@/lib/audit/audit-record", () => ({writeAuditRecord:m.audit}));

const start = new Date("2026-01-01");
const input = {tenantId:"alpha",personId:"person-a",categoryId:"cat-a",startsAt:start};
const actor = {id:"admin-a"};
const existing = {id:"member-a",categoryId:null,membershipType:"PASSIVE_MEMBER",status:"ACTIVE",startsAt:start,endsAt:null};
const categorized = {...existing,categoryId:"cat-a"};
beforeEach(() => {
  vi.resetAllMocks();
  m.tx.mockImplementation(fn=>fn({tenant:{findFirst:m.tenant},person:{findFirst:m.person},membershipCategory:{findFirst:m.category},personMembership:{findFirst:(query:{where:{OR?:unknown}})=>query.where.OR ? m.overlap(query) : m.find(query),create:m.create,update:m.update}}));
  m.tenant.mockResolvedValue({key:"alpha"});
  m.rights.mockResolvedValue({tenant:[PERMISSIONS.PEOPLE_MANAGE],platform:[]});
  m.person.mockResolvedValue({id:"person-a"});
  m.category.mockResolvedValue({id:"cat-a",legacyType:"PASSIVE_MEMBER"});
  m.find.mockResolvedValue(existing);
  m.overlap.mockResolvedValue(null);
  m.create.mockResolvedValue(categorized);
  m.update.mockResolvedValue(categorized);
});
describe("explicit membership category assignment",()=>{
  it("creates with the catalogue's canonical legacy class, scoped person and atomic audit",async()=>{
    expect(await createCategorizedMembership(input,actor)).toEqual(categorized);
    expect(m.person).toHaveBeenCalledWith(expect.objectContaining({where:{id:"person-a",tenantId:"alpha"}}));
    expect(m.category).toHaveBeenCalledWith(expect.objectContaining({where:{tenantId:"alpha",id:"cat-a",archivedAt:null}}));
    expect(m.create).toHaveBeenCalledWith(expect.objectContaining({data:expect.objectContaining({tenantId:"alpha",personId:"person-a",categoryId:"cat-a",membershipType:"PASSIVE_MEMBER"})}));
    expect(m.tx).toHaveBeenCalledWith(expect.any(Function),{isolationLevel:"Serializable"});
    expect(m.audit).toHaveBeenCalledWith(expect.any(Object),expect.objectContaining({tenantId:"alpha",entityId:"member-a",action:"membership_created"}));
  });
  it("denies missing tenant rights even if platform permission exists",async()=>{
    m.rights.mockResolvedValue({tenant:[],platform:[PERMISSIONS.PEOPLE_MANAGE]});
    await expect(createCategorizedMembership(input,actor)).rejects.toMatchObject({status:403});
    expect(m.create).not.toHaveBeenCalled();
  });
  it("denies impersonation",async()=>{
    await expect(createCategorizedMembership(input,{...actor,isImpersonating:true})).rejects.toMatchObject({status:403});
    expect(m.create).not.toHaveBeenCalled();
  });
  it("rejects foreign person, missing or archived category",async()=>{
    m.person.mockResolvedValueOnce(null);
    await expect(createCategorizedMembership(input,actor)).rejects.toMatchObject({status:404});
    m.category.mockResolvedValueOnce(null);
    await expect(createCategorizedMembership(input,actor)).rejects.toMatchObject({status:404});
    expect(m.create).not.toHaveBeenCalled();
  });
  it("links an existing matching legacy record without altering its class",async()=>{
    await updateCategorizedMembership("alpha","person-a","member-a","cat-a",{},actor);
    expect(m.update).toHaveBeenCalledWith(expect.objectContaining({where:{id:"member-a",tenantId:"alpha",personId:"person-a"},data:{categoryId:"cat-a"}}));
  });
  it("refuses incompatible legacy class and category reassignment",async()=>{
    m.category.mockResolvedValueOnce({id:"other",legacyType:"ACTIVE_MEMBER"});
    await expect(updateCategorizedMembership("alpha","person-a","member-a","other",{},actor)).rejects.toMatchObject({status:409});
    m.find.mockResolvedValue(categorized);
    await expect(updateCategorizedMembership("alpha","person-a","member-a","other",{},actor)).rejects.toMatchObject({status:409});
    expect(m.update).not.toHaveBeenCalled();
  });
  it("preserves existing category even after archival and validates dates",async()=>{
    m.find.mockResolvedValue(categorized);
    await expect(updateCategorizedMembership("alpha","person-a","member-a",undefined,{endsAt:new Date("2025-01-01")},actor)).rejects.toMatchObject({status:400});
    await updateCategorizedMembership("alpha","person-a","member-a",undefined,{status:"ENDED",endsAt:new Date("2026-12-31")},actor);
    expect(m.category).not.toHaveBeenCalled();
    expect(m.update).toHaveBeenCalledWith(expect.objectContaining({data:expect.objectContaining({categoryId:"cat-a",status:"ENDED"})}));
  });
  it("rejects an overlapping categorised period without writing or auditing", async () => {
    const endsAt = new Date("2026-09-30T08:00:00Z");
    const startsAt = new Date("2026-01-01T16:00:00Z");
    m.overlap.mockResolvedValueOnce({ id: "period-a" });
    await expect(createCategorizedMembership({ ...input, startsAt, endsAt }, actor)).rejects.toMatchObject({ status: 409 });
    expect(m.overlap).toHaveBeenCalledWith({
      where: {
        tenantId: "alpha", personId: "person-a", categoryId: "cat-a",
        startsAt: { lt: new Date("2026-10-01") },
        OR: [{ endsAt: null }, { endsAt: { gte: start } }],
      },
      select: { id: true },
    });
    expect(m.create).not.toHaveBeenCalled();
    expect(m.audit).not.toHaveBeenCalled();
  });

  it("uses the selected category instead of the legacy class when looking for overlap", async () => {
    m.category.mockResolvedValueOnce({ id: "cat-b", legacyType: "PASSIVE_MEMBER" });
    await createCategorizedMembership({ ...input, categoryId: "cat-b" }, actor);
    expect(m.overlap).toHaveBeenCalledWith(expect.objectContaining({
      where: {
        tenantId: "alpha", personId: "person-a", categoryId: "cat-b",
        OR: [{ endsAt: null }, { endsAt: { gte: start } }],
      },
    }));
  });

  it("checks a classification of a legacy record against other periods and omits the edited record", async () => {
    m.overlap.mockResolvedValueOnce({ id: "another" });
    await expect(updateCategorizedMembership("alpha", "person-a", "member-a", "cat-a", {}, actor))
      .rejects.toMatchObject({ status: 409 });
    expect(m.overlap).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ id: { not: "member-a" }, categoryId: "cat-a" }),
    }));
    expect(m.update).not.toHaveBeenCalled();
  });

  it("blocks extension into an overlapping period and still permits shortening the existing period", async () => {
    const originalEnd = new Date("2026-09-30");
    m.find.mockResolvedValue({ ...categorized, endsAt: originalEnd });
    m.overlap.mockResolvedValueOnce({ id: "another" });
    await expect(updateCategorizedMembership("alpha", "person-a", "member-a", undefined, { endsAt: null }, actor))
      .rejects.toMatchObject({ status: 409 });

    const shorterEnd = new Date("2026-09-29");
    await updateCategorizedMembership("alpha", "person-a", "member-a", undefined, { endsAt: shorterEnd }, actor);
    expect(m.overlap).toHaveBeenCalledTimes(1);
    expect(m.update).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ endsAt: shorterEnd }),
    }));
  });

  it("can correct a legacy timestamp without treating the same calendar day as an extension", async () => {
    m.find.mockResolvedValue({ ...categorized, startsAt: new Date("2026-01-01T12:00:00Z") });
    await updateCategorizedMembership("alpha", "person-a", "member-a", undefined, { startsAt: start }, actor);
    expect(m.overlap).not.toHaveBeenCalled();
  });

  it("requires an end date to close a categorised period", async () => {
    m.find.mockResolvedValue(categorized);
    await expect(updateCategorizedMembership("alpha", "person-a", "member-a", undefined, { status: "ENDED" }, actor))
      .rejects.toMatchObject({ status: 400 });
    expect(m.update).not.toHaveBeenCalled();
  });

  it("checks an inactive membership for overlap when reactivated", async () => {
    m.find.mockResolvedValue({ ...categorized, status: "INACTIVE" });
    m.overlap.mockResolvedValue({ id: "another" });
    await expect(updateCategorizedMembership("alpha", "person-a", "member-a", undefined, { status: "ACTIVE" }, actor))
      .rejects.toMatchObject({ status: 409 });
    expect(m.update).not.toHaveBeenCalled();
  });

  it("does not mutate ended or foreign records",async()=>{
    m.find.mockResolvedValueOnce(null);
    await expect(updateCategorizedMembership("alpha","person-a","member-a","cat-a",{},actor)).rejects.toMatchObject({status:404});
    m.find.mockResolvedValueOnce({...categorized,status:"ENDED"});
    await expect(updateCategorizedMembership("alpha","person-a","member-a","cat-a",{},actor)).rejects.toMatchObject({status:409});
    expect(m.update).not.toHaveBeenCalled();
  });
});

describe("explicit record reconciliation", () => {
  const reviewed = new Date("2026-12-26T10:00:00.000Z");
  const review = {expectedUpdatedAt: reviewed.toISOString(), now: new Date("2026-12-27T12:00:00Z")};
  const reconcile = () => updateCategorizedMembership("alpha","person-a","member-a","cat-a",{},actor,review);
  beforeEach(() => {
    m.rights.mockResolvedValue({tenant:MEMBERSHIP_CATEGORY_MANAGE_PERMISSIONS,platform:[]});
    m.find.mockResolvedValue({...existing,updatedAt:reviewed});
  });
  it("changes only the explicitly selected category with a fresh version and atomic audit", async () => {
    await reconcile();
    expect(m.find).toHaveBeenCalledWith(expect.objectContaining({where:{id:"member-a",tenantId:"alpha",personId:"person-a",person:{tenantId:"alpha",isActive:true}}}));
    expect(m.update).toHaveBeenCalledWith(expect.objectContaining({where:{id:"member-a",tenantId:"alpha",personId:"person-a",categoryId:null,updatedAt:reviewed},data:{categoryId:"cat-a"}}));
    expect(m.audit).toHaveBeenCalledWith(expect.anything(),expect.objectContaining({action:"membership_updated",afterJson:expect.objectContaining({source:"legacy_reconciliation",authSideEffect:"none"})}));
  });
  it("blocks stale, historical, archived or wrong-tenant records without mutation", async () => {
    for (const record of [
      {...existing,updatedAt:new Date("2026-12-26T10:00:01Z")},
      {...existing,updatedAt:reviewed,status:"ENDED"},
      {...existing,updatedAt:reviewed,endsAt:new Date("2026-01-02")},
      {...existing,updatedAt:reviewed,categoryId:"archived"},
    ]) { m.find.mockResolvedValueOnce(record); await expect(reconcile()).rejects.toMatchObject({status:409}); }
    m.find.mockResolvedValueOnce(null);
    await expect(reconcile()).rejects.toMatchObject({status:404});
    expect(m.update).not.toHaveBeenCalled();
    expect(m.audit).not.toHaveBeenCalled();
  });
  it("requires full live taxonomy authority, same-class category and forbids unrelated edits", async () => {
    m.rights.mockResolvedValueOnce({tenant:[PERMISSIONS.PEOPLE_MANAGE],platform:MEMBERSHIP_CATEGORY_MANAGE_PERMISSIONS});
    await expect(reconcile()).rejects.toMatchObject({status:403});
    m.category.mockResolvedValueOnce({id:"cat-a",legacyType:"ACTIVE_MEMBER"});
    await expect(reconcile()).rejects.toMatchObject({status:409});
    await expect(updateCategorizedMembership("alpha","person-a","member-a","cat-a",{notes:"unexpected"},actor,review)).rejects.toMatchObject({status:409});
    expect(m.update).not.toHaveBeenCalled();
  });
});
