import type { Prisma } from "@prisma/client";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { canClaimSponsorRecordDelivery, hasSponsorRecordViewAuthority } from "@/lib/communication/sponsor/sponsor-record-delivery-guard";
import { PERMISSIONS } from "@/lib/permissions/permissions";

// No cache during mutation. Exercise the actual canonical role/override
// mapping plus actual sponsor candidate collection and selection.
vi.mock("@/lib/permissions/active-render-membership", () => ({
  getActiveRenderMembership: () => { throw new Error("render cache is forbidden"); },
}));
const db = {
  tenantMembership: { findFirst: vi.fn() },
  userRole: { findMany: vi.fn(), count: vi.fn() },
  userPermissionOverride: { findMany: vi.fn() },
  sponsorOrganisation: { findFirst: vi.fn() },
};
const tx = db as unknown as Prisma.TransactionClient;
const scope = { tenantId: "club-a", tenantKey: "a", actorUserId: "actor-a", targetId: "sponsor-a" };
const recipients = ["a@example.test", "billing@example.test"];
const check = () => canClaimSponsorRecordDelivery(tx, scope, recipients);
const contact = (overrides = {}) => ({
  id: "contact-a", firstName: "Alex", lastName: "Fixture", email: recipients[0],
  personId: null, communicationPreferences: [], ...overrides,
});
const sponsor = (contacts = [contact()]) => ({
  id: scope.targetId, companyEmail: recipients[0], invoiceEmail: recipients[1], contacts,
});
const role = (keys: string[], tenantId: string|null = scope.tenantId, permissionScope = "TENANT") => ({
  userId: scope.actorUserId, tenantId,
  role: { rolePermissions: keys.map(key => ({ permission: { key, scope: permissionScope } })) },
});
const override = (key: string, effect: "ALLOW"|"DENY", grantableByAdmin = true) => ({
  userId: scope.actorUserId, effect, permission: { key, scope: "TENANT", grantableByAdmin },
});
describe("fresh transactional sponsor send authority", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    db.tenantMembership.findFirst.mockResolvedValue({id:"member-a"});
    db.userRole.findMany.mockResolvedValue([role([PERMISSIONS.SPONSORING_MANAGE, PERMISSIONS.COMMUNICATION_INBOX_REPLY])]);
    db.userRole.count.mockResolvedValue(0);
    db.userPermissionOverride.findMany.mockResolvedValue([]);
    db.sponsorOrganisation.findFirst.mockResolvedValue(sponsor());
  });
  it("allows a current reader with both view grants to check changes without conferring send rights", async () => {
    db.userRole.findMany.mockResolvedValue([role([PERMISSIONS.SPONSORING_VIEW, PERMISSIONS.COMMUNICATION_INBOX_VIEW])]);
    expect(await hasSponsorRecordViewAuthority(tx, scope)).toBe(true);
    expect(await check()).toBe(false);
    db.userPermissionOverride.findMany.mockResolvedValueOnce([override(PERMISSIONS.SPONSORING_VIEW, "DENY")]);
    expect(await hasSponsorRecordViewAuthority(tx, scope)).toBe(false);
    db.tenantMembership.findFirst.mockResolvedValueOnce(null);
    expect(await hasSponsorRecordViewAuthority(tx, scope)).toBe(false);
    db.userRole.findMany.mockResolvedValueOnce([role([PERMISSIONS.SPONSORING_MANAGE])]);
    expect(await hasSponsorRecordViewAuthority(tx, scope)).toBe(false);
    db.userRole.findMany.mockResolvedValueOnce([role([PERMISSIONS.COMMUNICATION_INBOX_VIEW])]);
    expect(await hasSponsorRecordViewAuthority(tx, scope)).toBe(false);
    expect(db.sponsorOrganisation.findFirst).not.toHaveBeenCalled();
  });
  it("requires fresh scoped role and bounded complete candidate evidence without legacy fallback for normal managers", async () => {
    expect(await check()).toBe(true);
    expect(db.tenantMembership.findFirst).toHaveBeenCalledExactlyOnceWith({
      where:{tenantId:scope.tenantId,userId:scope.actorUserId,isActive:true,user:{isActive:true},tenant:{key:scope.tenantKey,status:"ACTIVE"}},
      select:{id:true},
    });
    expect(db.userRole.findMany.mock.calls[0]![0].where).toEqual({userId:scope.actorUserId,user:{isActive:true},OR:[
      {tenantId:null,orgUnitId:null,scopeMode:null,role:{scope:"PLATFORM",tenantId:null,isArchived:false,isTemplate:false}},
      {tenantId:scope.tenantId,orgUnitId:null,scopeMode:null,role:{scope:"TENANT",tenantId:scope.tenantId,isArchived:false,isTemplate:false}},
    ]});
    expect(db.userPermissionOverride.findMany.mock.calls[0]![0].where).toEqual({tenantId:scope.tenantId,userId:scope.actorUserId});
    expect(db.sponsorOrganisation.findFirst.mock.calls[0]![0]).toMatchObject({
      where:{id:scope.targetId,tenantId:scope.tenantId,status:"ACTIVE"},
      select:{contacts:{where:{tenantId:scope.tenantId,isActive:true},take:501,
        select:{communicationPreferences:{where:{tenantId:scope.tenantId,category:"SPONSOR_COMMERCIAL",channel:"EMAIL",explicitState:"DISABLED"}}}}},
    });
    expect(db.userRole.count).not.toHaveBeenCalled();
  });
  it("denies inactive/missing user, membership, tenant or key without reading recipient data", async () => {
    db.tenantMembership.findFirst.mockResolvedValueOnce(null);
    expect(await check()).toBe(false);
    expect(db.userRole.findMany).not.toHaveBeenCalled();
    expect(db.sponsorOrganisation.findFirst).not.toHaveBeenCalled();
  });
  it("requires both manage and reply, not read-only or an unrelated tenant role", async () => {
    db.userRole.findMany.mockResolvedValueOnce([role([PERMISSIONS.SPONSORING_VIEW,PERMISSIONS.COMMUNICATION_INBOX_VIEW])]);
    expect(await check()).toBe(false);
    db.userRole.findMany.mockResolvedValueOnce([role([PERMISSIONS.SPONSORING_MANAGE,PERMISSIONS.COMMUNICATION_INBOX_REPLY],"club-b")]);
    expect(await check()).toBe(false);
    db.userRole.findMany.mockResolvedValueOnce([role([PERMISSIONS.SPONSORING_MANAGE])]);
    expect(await check()).toBe(false);
    db.userRole.findMany.mockResolvedValueOnce([role([PERMISSIONS.COMMUNICATION_INBOX_REPLY])]);
    expect(await check()).toBe(false);
    expect(db.sponsorOrganisation.findFirst).not.toHaveBeenCalled();
  });
  it("applies canonical tenant-wide overrides, including a revocation between two checks", async () => {
    expect(await check()).toBe(true);
    db.userPermissionOverride.findMany.mockResolvedValueOnce([override(PERMISSIONS.COMMUNICATION_INBOX_REPLY,"DENY")]);
    expect(await check()).toBe(false);
    db.userPermissionOverride.findMany.mockResolvedValueOnce([override(PERMISSIONS.SPONSORING_MANAGE,"DENY")]);
    expect(await check()).toBe(false);
    db.userRole.findMany.mockResolvedValueOnce([role([PERMISSIONS.COMMUNICATION_INBOX_REPLY])]);
    db.userPermissionOverride.findMany.mockResolvedValueOnce([override(PERMISSIONS.SPONSORING_MANAGE,"ALLOW")]);
    expect(await check()).toBe(true);
    db.userRole.findMany.mockResolvedValueOnce([role([PERMISSIONS.COMMUNICATION_INBOX_REPLY])]);
    db.userPermissionOverride.findMany.mockResolvedValueOnce([override(PERMISSIONS.SPONSORING_MANAGE,"ALLOW",false)]);
    expect(await check()).toBe(false);
  });
  it("keeps admin management path strictly scoped and never treats it as reply authority alone", async () => {
    const reply = role([PERMISSIONS.COMMUNICATION_INBOX_REPLY]);
    const admin = { ...role([]), role:{key:"club_admin__a",isSystem:true,rolePermissions:[]} };
    db.userRole.findMany.mockResolvedValue([reply,admin]);
    expect(await check()).toBe(true);
    // The same filtered roles provide the canonical administrator metadata
    // and effective reply rights; no second count against another snapshot.
    expect(db.userRole.findMany.mock.calls[0]![0].select.role.select).toMatchObject({key:true,isSystem:true});
    expect(db.userRole.count).not.toHaveBeenCalled();
    db.userRole.findMany.mockResolvedValueOnce([admin]);
    expect(await check()).toBe(false);
    db.userRole.findMany.mockResolvedValueOnce([reply,{...admin,role:{...admin.role,isSystem:false}}]);
    expect(await check()).toBe(false);
    db.userRole.findMany.mockResolvedValueOnce([reply,{...admin,tenantId:"club-b"}]);
    expect(await check()).toBe(false);
    expect(db.userRole.count).not.toHaveBeenCalled();
  });
  it("never restores an explicitly denied sponsoring capability via the legacy admin fallback", async () => {
    const admin = { ...role([]), role:{key:"club_admin__a",isSystem:true,rolePermissions:[]} };
    db.userRole.findMany.mockResolvedValue([role([PERMISSIONS.COMMUNICATION_INBOX_REPLY]),admin]);
    db.userPermissionOverride.findMany.mockResolvedValue([override(PERMISSIONS.SPONSORING_MANAGE,"DENY")]);
    expect(await check()).toBe(false);
    expect(db.userRole.count).not.toHaveBeenCalled();
    expect(db.sponsorOrganisation.findFirst).not.toHaveBeenCalled();
    db.userRole.findMany.mockResolvedValueOnce([role([PERMISSIONS.COMMUNICATION_INBOX_VIEW]),admin]);
    db.userPermissionOverride.findMany.mockResolvedValueOnce([override(PERMISSIONS.SPONSORING_VIEW,"DENY")]);
    expect(await hasSponsorRecordViewAuthority(tx, scope)).toBe(false);
    expect(db.userRole.count).not.toHaveBeenCalled();
  });
  it("honours an explicit reply denial even with independent tenant administration and sponsor grants", async () => {
    db.userRole.findMany.mockResolvedValue([role([PERMISSIONS.SPONSORING_MANAGE,PERMISSIONS.USERS_MANAGE_MEMBERSHIPS])]);
    expect(await check()).toBe(true);
    db.userPermissionOverride.findMany.mockResolvedValue([override(PERMISSIONS.COMMUNICATION_INBOX_REPLY,"DENY")]);
    expect(await check()).toBe(false);
    expect(await hasSponsorRecordViewAuthority(tx,scope)).toBe(true);
    expect(db.sponsorOrganisation.findFirst).toHaveBeenCalledTimes(1);
  });
  it("denies changed, missing or foreign sponsor and changed unrecognized address", async () => {
    db.sponsorOrganisation.findFirst.mockResolvedValueOnce(null);
    expect(await check()).toBe(false);
    db.sponsorOrganisation.findFirst.mockResolvedValueOnce({...sponsor(),id:"different"});
    expect(await check()).toBe(false);
    db.sponsorOrganisation.findFirst.mockResolvedValueOnce({...sponsor([]),companyEmail:"new@example.test"});
    expect(await check()).toBe(false);
  });
  it("denies late duplicate contact opt-out, person linkage, and incomplete evidence", async () => {
    expect(await check()).toBe(true);
    db.sponsorOrganisation.findFirst.mockResolvedValueOnce(sponsor([contact({communicationPreferences:[{id:"off"}]})]));
    expect(await check()).toBe(false);
    db.sponsorOrganisation.findFirst.mockResolvedValueOnce(sponsor([contact({personId:"person-a"})]));
    expect(await check()).toBe(false);
    db.sponsorOrganisation.findFirst.mockResolvedValueOnce(sponsor(Array.from({length:501},(_,i)=>contact({id:"c"+i}))));
    expect(await check()).toBe(false);
  });
  it("does not silently authorize a subset or continue on infrastructure failure", async () => {
    expect(await canClaimSponsorRecordDelivery(tx,scope,[...recipients,recipients[0]])).toBe(false);
    db.userPermissionOverride.findMany.mockRejectedValueOnce(new Error("database unavailable"));
    await expect(check()).rejects.toThrow("database unavailable");
  });
});
