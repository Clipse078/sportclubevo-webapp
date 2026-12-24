import { beforeEach, describe, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({
  role: vi.fn(), membership: vi.fn(), person: vi.fn(), permissions: vi.fn(), thread: vi.fn(), upsert: vi.fn(),
  candidates: vi.fn(), prefs: vi.fn(), notify: vi.fn(), author: vi.fn(),
}));
vi.mock("@/lib/db/prisma", () => ({ prisma: {
  userRole: { findFirst: m.role },
  tenantMembership: { findFirst: m.membership, findMany: m.candidates },
  person: { findFirst: m.person }, communicationThread: { findFirst: m.thread, upsert: m.upsert },
  user: { findUnique: m.author },
}}));
vi.mock("@/lib/permissions/services/effective-permission-resolver", () => ({ createEffectivePermissionResolver: () => ({ getEffectivePermissions: m.permissions }) }));
vi.mock("@/lib/tenants/require-tenant", () => ({ requireTenant: async () => ({ id: "tenant-a", key:"a" }) }));
vi.mock("@/lib/notifications/preference-service", () => ({ loadEffectivePreferencesForUsers: m.prefs }));
vi.mock("@/lib/notifications/notification-service", () => ({ createNotificationIdempotent: m.notify }));
vi.mock("@/lib/communication/sponsor-internal-comment-mentions", () => ({ canUserViewSponsorInternalComments: vi.fn(), listSponsorInternalCommentMentionCandidates: vi.fn() }));
import { canUserAccessPersonInternalComments, assertPersonMentionIds, requirePersonInternalCommentTarget } from "@/lib/communication/person-internal-comment-access";
import { getCommunicationThreadByIdForTenant, getCommunicationThreadForTarget, getCommunicationThreadByInboundTokenForTenant, getOrCreateCommunicationThreadForTarget } from "@/lib/communication/thread-service";
import { listMentionCandidatesForTenant } from "@/lib/communication/mention-candidates";
import { emitInternalCommentMentionNotifications } from "@/lib/communication/internal-comment-mention-producer";
import { internalCommentTargetHref } from "@/lib/notifications/deduplication";

describe("person internal collaboration", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    m.membership.mockResolvedValue({id:"active"});
    m.permissions.mockResolvedValue({tenant:["people.view","people.manage"],platform:[]});
    m.person.mockResolvedValue({id:"person-a"});
    m.thread.mockResolvedValue(null);
    m.author.mockResolvedValue({firstName:"Sample", lastName:"Staff", person:null});
  });
  it("allows staff with tenant-wide people.view to collaborate without editing people", async () => {
    m.permissions.mockResolvedValue({tenant:["people.view"],platform:[]});
    m.role.mockResolvedValue({id:"club-role"});
    expect(await assertPersonMentionIds("tenant-a",["viewer"])).toEqual(["viewer"]);
    expect(m.role).toHaveBeenCalledWith(expect.objectContaining({where:{
      userId:"viewer",tenantId:"tenant-a",orgUnitId:null,
      role:{tenantId:"tenant-a",scope:"TENANT",isArchived:false,
        rolePermissions:{some:{permission:{scope:"TENANT",key:"people.view"}}}},
    }}));
    m.candidates.mockResolvedValue([{user:{id:"viewer",firstName:"Sample",lastName:"Viewer",email:"viewer@example.invalid",person:null}}]);
    const results = await listMentionCandidatesForTenant({id:"tenant-a",key:"a"},"Sample",{targetType:"PERSON",targetId:"person-a"});
    expect(results.map(r=>r.id)).toEqual(["viewer"]);
    expect(m.candidates.mock.calls[0][0].where.user.userRoles.some.role.rolePermissions.some.permission.key.in).toContain("people.view");
    m.permissions.mockResolvedValue({tenant:[],platform:["people.view"]});
    expect(await canUserAccessPersonInternalComments("tenant-a","viewer")).toBe(false);
  });
  it("rejects inactive, scoped-only and other-domain users; no mention grants", async () => {
    m.membership.mockResolvedValueOnce(null);
    expect(await canUserAccessPersonInternalComments("tenant-a","outsider")).toBe(false);
    m.permissions.mockResolvedValueOnce({tenant:["people.view"],platform:[]});
    await expect(assertPersonMentionIds("tenant-a", ["viewer"])).rejects.toMatchObject({code:"MENTION_FORBIDDEN"});
    m.permissions.mockResolvedValueOnce({tenant:["registrations.edit"],platform:[]});
    expect(await canUserAccessPersonInternalComments("tenant-a","other")).toBe(false);
    expect(await assertPersonMentionIds("tenant-a", ["staff","staff"])).toEqual(["staff"]);
  });
  it("validates target tenant and leaves generic email and inbound threads excluded", async () => {
    m.person.mockResolvedValueOnce(null);
    await expect(requirePersonInternalCommentTarget("tenant-a","foreign")).rejects.toMatchObject({code:"TARGET_NOT_FOUND"});
    expect(m.person).toHaveBeenCalledWith({where:{id:"foreign",tenantId:"tenant-a"},select:{id:true}});
    await expect(getCommunicationThreadForTarget("a","PERSON","person-a")).rejects.toMatchObject({code:"UNSUPPORTED_TARGET_TYPE"});
    await getCommunicationThreadByIdForTenant("tenant-a", "private");
    expect(m.thread.mock.calls.at(-1)?.[0].where).toMatchObject({tenantId:"tenant-a",targetType:{not:"PERSON"}});
    await getCommunicationThreadByInboundTokenForTenant("tenant-a","opaque");
    expect(m.thread.mock.calls.at(-1)?.[0].where).toMatchObject({targetType:{not:"PERSON"}});
    await getOrCreateCommunicationThreadForTarget("a","PERSON","person-a","staff",true);
    expect(m.upsert).toHaveBeenCalledWith(expect.objectContaining({where:{tenantId_targetType_targetId:{tenantId:"tenant-a",targetType:"PERSON",targetId:"person-a"}}}));
  });
  it("uses bounded active staff candidate search and excludes revoked users", async () => {
    m.candidates.mockResolvedValue([{user:{id:"staff",firstName:"Sample",lastName:"Staff",email:"staff@example.invalid",person:null}},{user:{id:"revoked",firstName:"Sample",lastName:"Revoked",email:"revoked@example.invalid",person:null}}]);
    m.permissions.mockImplementation(async ({userId})=>({tenant:userId==="staff"?["people.view","people.manage"]:["people.view"],platform:[]}));
    const results=await listMentionCandidatesForTenant({id:"tenant-a",key:"a"},"Sample",{targetType:"PERSON",targetId:"person-a"});
    expect(results.map(x=>x.id)).toEqual(["staff"]);
    expect(m.candidates.mock.calls[0][0]).toMatchObject({take:60,where:{tenantId:"tenant-a",isActive:true,user:{isActive:true}}});
  });
  it("only notifies eligible staff in-app, deduplicates mentions, omits comment and profile data", async () => {
    m.permissions.mockImplementation(async ({userId})=>({tenant:userId==="revoked"?["people.view"]:["people.view","people.manage"],platform:[]}));
    m.prefs.mockResolvedValue(new Map([["staff",{inAppEnabled:true,emailEnabled:true,pushEnabled:true}]]));
    await emitInternalCommentMentionNotifications({tenantId:"tenant-a",tenantKey:"a",threadId:"thread-a",commentId:"comment-a",targetType:"PERSON",targetId:"person-a",commentExcerpt:"private comment",authorUserId:"author",mentionedUserIds:["staff","staff","revoked","author"]});
    expect(m.notify).toHaveBeenCalledTimes(1);
    expect(m.notify.mock.calls[0][1]).toMatchObject({recipientUserId:"staff",href:internalCommentTargetHref("PERSON","person-a"),preferences:{inAppEnabled:true,emailEnabled:false,pushEnabled:false}});
    expect(JSON.stringify(m.notify.mock.calls[0][1])).not.toContain("private comment");
  });
});
