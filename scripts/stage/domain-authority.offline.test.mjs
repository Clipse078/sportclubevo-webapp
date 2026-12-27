// Real Prisma live permission snapshots and existing role fallbacks. Synthetic
// actors exclusively; no route side effects, real messages or external requests.
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { accessDatabase } from "./access-memory.mjs";
import { PERMISSIONS as P } from "../../lib/permissions/permissions";
import { resolveSponsorAudienceAuthorization } from "../../lib/sponsoring/sponsor-authorization";
import { resolvePlatformTemplateAuthorization } from "../../lib/communication/templates/platform-template-authorization";
import { readAccessMatrix } from "../../lib/permissions/access-matrix-actions";
import { resolveClubCommunicationAuthorization } from "../../lib/communication/club/club-communication-authorization";
const state = vi.hoisted(() => ({ user: {id:"admin",activeTenantId:"club"}, inboxScope:{id:"club",key:"club"} }));
vi.mock("server-only", () => ({}));
vi.mock("@/auth", () => ({ auth: async () => ({ user:state.user }) }));
vi.mock("@/lib/tenants/active-tenant", () => ({ getActiveTenant: async () => state.inboxScope }));
vi.mock("@/lib/permissions/require-any-permission", () => ({ requireAnyPermission: async () => ({ user:state.user }) }));
vi.mock("@/lib/db/prisma", () => ({ get prisma() { return state.db; } }));
let fixture, db;
const scope = { tenantId: "club", tenantKey: "club", userId: "admin" };
const sponsor = (overrides = {}) => resolveSponsorAudienceAuthorization({...scope,...overrides});
const club = (overrides = {}) => resolveClubCommunicationAuthorization({...scope,...overrides});
const template = (overrides = {}) => resolvePlatformTemplateAuthorization({...scope,...overrides});
const keys = [P.SPONSORING_VIEW,P.SPONSORING_MANAGE,P.COMMUNICATION_CLUB_VIEW,
  P.COMMUNICATION_CLUB_SEND,P.COMMUNICATION_CLUB_ENGAGEMENT_DETAIL, P.USERS_VIEW, P.USERS_MANAGE_MEMBERSHIPS, P.COMMUNICATION_TEMPLATES_VIEW, P.COMMUNICATION_TEMPLATES_MANAGE, P.COMMUNICATION_INBOX_SETTINGS, P.COMMUNICATION_INBOX_VIEW, P.COMMUNICATION_INBOX_MANAGE, P.COMMUNICATION_INBOX_REPLY, P.COMMUNICATION_TEAM_SEND, P.COMMUNICATION_ZIELGRUPPEN_MANAGE,P.PEOPLE_CONTACT_VIEW,P.PEOPLE_CONTACT_MANAGE];

beforeAll(async () => {
  fixture = await accessDatabase();
  db = state.db = fixture.db;
  await db.tenant.createMany({data:["club","other"].map(id=>({id,key:id,name:id}))});
  await db.user.createMany({data:["admin","sender","platform"].map(id=>({id,email:id+"@example.invalid",passwordHash:"!",firstName:"Synthetic",lastName:id}))});
  await db.tenantMembership.createMany({data:["admin","sender","platform"].map(userId=>({userId,tenantId:"club"}))});
  await db.permission.createMany({data:keys.map(key=>({id:key,key,name:key,module:"USERS",grantableByAdmin:true}))});
  await db.role.createMany({data:[
    {id:"admin",key:"club_admin__club",name:"Legacy",scope:"TENANT",tenantId:"club",isSystem:true},
    {id:"sender",key:"synthetic_sender",name:"Sender",scope:"TENANT",tenantId:"club"},
    {id:"platform",key:"super_admin",name:"Platform",scope:"PLATFORM"},
  ]});
  await db.rolePermission.createMany({data:[P.SPONSORING_MANAGE,P.COMMUNICATION_CLUB_SEND,P.COMMUNICATION_TEMPLATES_MANAGE].map(permissionId=>({permissionId,roleId:"sender"}))});
  await db.rolePermission.createMany({data:[P.USERS_VIEW,P.USERS_MANAGE_MEMBERSHIPS].map(permissionId=>({permissionId,roleId:"admin"}))});
  await db.userRole.createMany({data:[{userId:"admin",roleId:"admin",tenantId:"club"},{userId:"sender",roleId:"sender",tenantId:"club"},{userId:"platform",roleId:"platform"}]});
});
afterAll(async () => fixture?.close());

async function deny(userId, permissionId, run) {
  const row = await db.userPermissionOverride.create({data:{userId,tenantId:"club",permissionId,effect:"DENY"}});
  try { await run(); } finally { await db.userPermissionOverride.delete({where:{id:row.id}}); }
}
test("preserves canonical admin fallback and ordinary direct permissions without granting deletion", async () => {
  expect(await sponsor()).toMatchObject({canViewSponsorData:true,canManageSponsorData:true,canDeleteSponsorData:true});
  expect(await club()).toMatchObject({canView:true,canSend:true,canViewEngagementDetail:true});
  expect(await sponsor({userId:"sender"})).toMatchObject({canViewSponsorData:true,canManageSponsorData:true,canDeleteSponsorData:false});
  expect(await club({userId:"sender"})).toMatchObject({canView:true,canSend:true,canViewEngagementDetail:true});
  expect(await sponsor({userId:"platform"})).toMatchObject({canManageSponsorData:true});
});
test("explicit sponsoring manage and club send denials prevent implicit administrator authority", async () => {
  for (const userId of ["admin","sender","platform"]) {
    await deny(userId,P.SPONSORING_MANAGE,async()=>expect(await sponsor({userId})).toMatchObject({canManageSponsorData:false,canDeleteSponsorData:false}));
    await deny(userId,P.COMMUNICATION_CLUB_SEND,async()=>expect(await club({userId})).toMatchObject({canSend:false,canManageDrafts:false}));
  }
  await deny("admin",P.COMMUNICATION_CLUB_SEND,async()=>expect(await club()).toMatchObject({canView:true,canSend:false}));
});
test("sensitive recipient detail can be explicitly denied while draft/send authority remains separate", async () => {
  for (const userId of ["admin","sender","platform"]) {
    await deny(userId,P.COMMUNICATION_CLUB_ENGAGEMENT_DETAIL,async()=>expect(await club({userId})).toMatchObject({canView:true,canSend:true,canViewEngagementDetail:false,engagementDetailDenied:true}));
  }
});
test("exact active membership and tenant key bind all grants including global admin fallback", async () => {
  for (const userId of ["admin","sender","platform"]) {
    for (const bad of [{tenantId:"other",tenantKey:"other"},{tenantKey:"other"}]) {
      expect(await sponsor({...bad,userId})).toMatchObject({canViewSponsorData:false,canManageSponsorData:false});
      expect(await club({...bad,userId})).toMatchObject({canView:false,canSend:false,canViewEngagementDetail:false});
    }
    await db.tenantMembership.update({where:{tenantId_userId:{tenantId:"club",userId}},data:{isActive:false}});
    try {
      expect(await sponsor({userId})).toMatchObject({canViewSponsorData:false});
      expect(await club({userId})).toMatchObject({canView:false});
    } finally { await db.tenantMembership.update({where:{tenantId_userId:{tenantId:"club",userId}},data:{isActive:true}}); }
  }
});

test("authorized access review projects exactly the actual domain rules, before and after a sensitive denial", async () => {
  async function check(userId) {
    const result = await readAccessMatrix("club",userId);
    expect(result).toHaveProperty("review.domainCapabilities");
    const actualClub = await club({userId});
    const { tenantId, tenantKey, userId: subject, ...communication } = actualClub;
    expect(result.review.domainCapabilities.sponsoring).toEqual(await sponsor({userId}));
    expect(result.review.domainCapabilities.communication).toEqual(communication);
    expect(result.review.domainCapabilities.templates).toEqual(await template({userId}));
    expect(subject).toBe(userId);
    expect(tenantId).toBe("club");
    expect(tenantKey).toBe("club");
    return result.review.domainCapabilities;
  }
  for (const userId of ["admin","sender","platform"]) {
    await check(userId);
    await deny(userId,P.COMMUNICATION_CLUB_ENGAGEMENT_DETAIL,async()=>{
      expect((await check(userId)).communication).toMatchObject({canSend:true,engagementDetailDenied:true,canViewEngagementDetail:false});
    });
  }
});

test("template write fallback is independent of reading and cannot restore explicit denials", async () => {
  for (const userId of ["admin","sender","platform"]) {
    expect(await template({userId})).toEqual({canView:true,canManage:true});
    await deny(userId,P.COMMUNICATION_TEMPLATES_MANAGE,async()=>{
      expect(await template({userId})).toEqual({canView:userId!=="sender",canManage:false});
    });
    expect(await template({userId,tenantId:"other",tenantKey:"other"})).toEqual({canView:false,canManage:false});
  }
});

test("the workspace only projects independently reachable live domains and loses access on the next read", async () => {
  const { getRequestCommunicationWorkspaceAccess } = await import("../../lib/communication/request-workspace-access");
  const workspace = (userId, tenantId = "club", tenantKey = "club") =>
    getRequestCommunicationWorkspaceAccess(userId,tenantId,tenantKey);
  for (const userId of ["admin","sender"]) {
    const actual = await workspace(userId);
    expect(actual.access).toMatchObject({
      mitteilungen: (await club({userId})).canView,
      mitteilungenSend: (await club({userId})).canSend,
      vorlagen: (await template({userId})).canView,
    });
    await deny(userId,P.COMMUNICATION_CLUB_SEND,async()=>{
      expect((await workspace(userId)).access.mitteilungenSend).toBe(false);
    });
    await deny(userId,P.COMMUNICATION_TEMPLATES_MANAGE,async()=>{
      expect((await workspace(userId)).access.vorlagen).toBe(userId==="admin");
    });
    expect(await workspace(userId,"other","other")).toBeNull();
    expect(await workspace(userId,"club","other")).toBeNull();
    await db.tenantMembership.update({where:{tenantId_userId:{tenantId:"club",userId}},data:{isActive:false}});
    try { expect(await workspace(userId)).toBeNull(); }
    finally { await db.tenantMembership.update({where:{tenantId_userId:{tenantId:"club",userId}},data:{isActive:true}}); }
  }
  // Global role alone is not a tenant page gate.
  expect((await workspace("platform")).access).toMatchObject({mitteilungen:false,mitteilungenSend:false,vorlagen:false});
});

test("mailbox settings are separate from ordinary inbox and template access, and effective review matches live settings gate", async () => {
  const { getRequestCommunicationWorkspaceAccess } = await import("../../lib/communication/request-workspace-access");
  const workspace = (userId, tenantId="club", tenantKey="club") => getRequestCommunicationWorkspaceAccess(userId,tenantId,tenantKey);
  async function check(userId, expected, denied = false) {
    expect((await workspace(userId)).mailboxSettings).toBe(expected);
    const result = await readAccessMatrix("club", userId);
    expect(result.review.domainCapabilities.mailboxSettings).toEqual({canView:expected,denied});
  }
  await check("sender", false);
  await check("platform", false);
  await check("admin", true);
  await deny("admin", P.COMMUNICATION_INBOX_SETTINGS, async () => await check("admin", false, true));
  const grant = await db.userPermissionOverride.create({data:{userId:"sender",tenantId:"club",permissionId:P.COMMUNICATION_INBOX_SETTINGS,effect:"ALLOW"}});
  try {
    await check("sender", true);
    expect(await workspace("sender","other","other")).toBeNull();
    expect(await workspace("sender","club","other")).toBeNull();
  } finally { await db.userPermissionOverride.delete({where:{id:grant.id}}); }
});

test("real fresh membership and role snapshot controls the shared inbox route independently of the mocked generic route gate", async () => {
  const { requireInboxTenantRoute } = await import("../../lib/communication/inbox/tenant-route-access");
  const check = async keys => {
    const result = await requireInboxTenantRoute(keys);
    if (!result.ok) {
      expect(result.response.status).toBe(403);
      expect(result.response.headers.get("cache-control")).toBe("private, no-store");
    }
    return result.ok;
  };
  const previous = state.user;
  try {
    state.user={id:"platform",activeTenantId:"club"};
    expect(await check("VIEW")).toBe(false);
    state.user={id:"sender",activeTenantId:"club"};
    expect(await check("VIEW")).toBe(false);
    const grant = await db.userPermissionOverride.create({data:{userId:"sender",tenantId:"club",permissionId:P.COMMUNICATION_INBOX_VIEW,effect:"ALLOW"}});
    try {
      expect(await check("VIEW")).toBe(true);
      expect(await check("MANAGE")).toBe(false);
      expect(await check("REPLY")).toBe(false);
      state.inboxScope={id:"other",key:"other"};
      expect(await check("VIEW")).toBe(false);
      state.inboxScope={id:"club",key:"other"};
      expect(await check("VIEW")).toBe(false);
      state.inboxScope={id:"club",key:"club"};
      await db.tenantMembership.update({where:{tenantId_userId:{tenantId:"club",userId:"sender"}},data:{isActive:false}});
      try { expect(await check("VIEW")).toBe(false); }
      finally { await db.tenantMembership.update({where:{tenantId_userId:{tenantId:"club",userId:"sender"}},data:{isActive:true}}); }
    } finally { await db.userPermissionOverride.delete({where:{id:grant.id}}); }
  } finally { state.user=previous; state.inboxScope={id:"club",key:"club"}; }
});

test("direct-message discovery, effective review and actual scope respect an explicit denial of club send", async () => {
  const { resolveLiveDirectMessageScope } = await import("../../lib/communication/direct/live-direct-scope");
  const { getRequestCommunicationWorkspaceAccess } = await import("../../lib/communication/request-workspace-access");
  const { resolveCommunicationAudienceCapabilities } = await import("../../lib/communication/audience/communication-audience-capabilities");
  const check = async (userId, expected) => {
    expect(await resolveLiveDirectMessageScope({tenantId:"club",userId})).toBe(expected);
    expect((await getRequestCommunicationWorkspaceAccess(userId,"club","club")).directMessageScope).toBe(expected);
    const result=await readAccessMatrix("club",userId);
    expect(result.review.domainCapabilities.directMessageScope).toBe(expected);
    const caps=await resolveCommunicationAudienceCapabilities({tenantId:"club",userId,context:{kind:"DIRECT",tenantId:"club"}});
    expect(caps).toMatchObject({wholeOrganisation:expected==="CLUB",persons:expected!=="NONE",targetGroups:expected==="CLUB"});
  };
  await check("admin","CLUB");
  await check("sender","CLUB");
  await check("platform","NONE");
  await deny("admin",P.COMMUNICATION_CLUB_SEND,async()=>{
    await check("admin","NONE");
    const grant=await db.userPermissionOverride.create({data:{userId:"admin",tenantId:"club",permissionId:P.COMMUNICATION_TEAM_SEND,effect:"ALLOW"}});
    try { await check("admin","SCOPED"); } finally { await db.userPermissionOverride.delete({where:{id:grant.id}}); }
  });
  expect(await resolveLiveDirectMessageScope({tenantId:"other",userId:"admin"})).toBe("NONE");
});


test("reply and manage denial bind workspace, operation route, actual service and authorized rights review", async () => {
  const { getRequestCommunicationWorkspaceAccess } = await import("../../lib/communication/request-workspace-access");
  const { readLiveInboxOperations, assertCurrentInboxReplyPermission } = await import("../../lib/communication/inbox/reply-permission");
  const { requireInboxTenantRoute } = await import("../../lib/communication/inbox/tenant-route-access");
  const previous = state.user;
  try {
    state.user={id:"admin",activeTenantId:"club"};
    const check = async (canManage, canReply) => {
      const expected = {canView:true,canManage,canReply};
      const workspace = await getRequestCommunicationWorkspaceAccess("admin","club","club");
      const review=await readAccessMatrix("club","admin");
      expect(workspace.inboxOperations).toMatchObject(expected);
      expect(review.review.domainCapabilities.inboxOperations).toEqual(workspace.inboxOperations);
      expect(await readLiveInboxOperations("club","admin")).toMatchObject(expected);
      expect((await requireInboxTenantRoute("VIEW")).ok).toBe(true);
      expect((await requireInboxTenantRoute("MANAGE")).ok).toBe(canManage);
      expect((await requireInboxTenantRoute("REPLY")).ok).toBe(canReply);
      if (canReply) await expect(assertCurrentInboxReplyPermission("club","admin")).resolves.toBeUndefined();
      else await expect(assertCurrentInboxReplyPermission("club","admin")).rejects.toMatchObject({code:"FORBIDDEN"});
    };
    await check(true,true);
    await deny("admin",P.COMMUNICATION_INBOX_REPLY,async()=>await check(true,false));
    await deny("admin",P.COMMUNICATION_INBOX_MANAGE,async()=>await check(false,true));
    await expect(assertCurrentInboxReplyPermission("club","platform")).rejects.toMatchObject({code:"FORBIDDEN"});
    await expect(assertCurrentInboxReplyPermission("other","admin")).rejects.toMatchObject({code:"FORBIDDEN"});
  } finally { state.user=previous; }
});


test("sponsor inbox capabilities use the same exact snapshot for review, history and transactional authority", async () => {
  const {resolveSponsorRecordCommunicationAccess,hasSponsorRecordSendAuthority,hasSponsorRecordViewAuthority}=
    await import("../../lib/communication/sponsor/sponsor-record-delivery-guard");
  const record = {tenantId:"club",tenantKey:"club",actorUserId:"admin",targetId:"synthetic-sponsor"};
  const check=async (canView,canSend) => {
    const access=await resolveSponsorRecordCommunicationAccess(db,record);
    expect(access).toMatchObject({canView,canSend});
    const review=await readAccessMatrix("club","admin");
    expect(review.review.domainCapabilities.sponsorMessages).toEqual(access);
    expect(await hasSponsorRecordViewAuthority(db,record)).toBe(canView);
    expect(await hasSponsorRecordSendAuthority(db,record)).toBe(canSend);
  };
  await check(true,true);
  await deny("admin",P.COMMUNICATION_INBOX_REPLY,async()=>await check(true,false));
  await deny("admin",P.SPONSORING_MANAGE,async()=>await check(false,false));
  expect(await resolveSponsorRecordCommunicationAccess(db,{...record,tenantKey:"other"})).toBeNull();
  expect(await hasSponsorRecordSendAuthority(db,{...record,actorUserId:"platform"})).toBe(false);
});

test("actual current permission sources gate composer attachment purposes independently", async () => {
  const {readFreshRecordSources}=await import("../../lib/permissions/services/effective-permission-resolver");
  const {canStageComposerAttachment}=await import("../../lib/communication/attachment-upload-permissions");
  const check=async (inbox,club) => {
    const snapshot=await readFreshRecordSources(db,scope);
    expect(canStageComposerAttachment(snapshot,"INBOX_REPLY")).toBe(inbox);
    expect(canStageComposerAttachment(snapshot,"CAMPAIGN")).toBe(club);
  };
  await check(true,true);
  await deny("admin",P.COMMUNICATION_INBOX_REPLY,async()=>await check(false,true));
  await deny("admin",P.COMMUNICATION_CLUB_SEND,async()=>await check(true,false));
  expect(await readFreshRecordSources(db,{...scope,tenantKey:"other"})).toBeNull();
});

test("assignment/status transaction enforces live actor and destination rights, private participation, tenant and durable audit", async () => {
  const {assignCommunicationCenterConversation, setCommunicationCenterConversationStatus} =
    await import("../../lib/communication/inbox/conversation-service");
  const target = {tenantId:"club",actorUserId:"admin",conversationId:"private-case"};
  const assignment = {...target,assignedToUserId:"sender"};
  const current=()=>db.communicationCenterConversation.findUnique({where:{id:target.conversationId}});
  const audits=()=>db.auditLog.findMany({where:{tenantId:"club",entityId:target.conversationId},orderBy:{createdAt:"asc"}});
  await db.communicationCenterConversation.createMany({data:[
    {id:target.conversationId,tenantId:"club",channel:"SCE",subject:"Synthetic private"},
    {id:"shared-case",tenantId:"club",channel:"EMAIL",subject:"Synthetic shared"},
    {id:"foreign-case",tenantId:"other",channel:"EMAIL",subject:"Synthetic foreign"},
  ]});
  await db.communicationCenterConversationParticipant.create({data:{tenantId:"club",conversationId:target.conversationId,userId:"admin"}});
  // Existing active member has club-send but not inbox read.
  await expect(assignCommunicationCenterConversation({...assignment,conversationId:"shared-case"})).rejects.toMatchObject({code:"FORBIDDEN"});
  expect(await audits()).toHaveLength(0);
  const grant=await db.userPermissionOverride.create({data:{tenantId:"club",userId:"sender",permissionId:P.COMMUNICATION_INBOX_VIEW,effect:"ALLOW"}});
  try {
    await expect(assignCommunicationCenterConversation(assignment)).rejects.toMatchObject({code:"FORBIDDEN"});
    expect(await current()).toMatchObject({assignedToUserId:null});
    expect(await db.communicationCenterConversationParticipant.count({where:{conversationId:target.conversationId}})).toBe(1);
    await expect(assignCommunicationCenterConversation({...assignment,conversationId:"foreign-case"})).rejects.toMatchObject({code:"NOT_FOUND"});
    // This fixture explicitly makes the recipient an existing participant;
    // assignment itself cannot add participation.
    await db.communicationCenterConversationParticipant.create({data:{tenantId:"club",conversationId:target.conversationId,userId:"sender"}});
    await deny("admin",P.COMMUNICATION_INBOX_MANAGE,async()=>{
      await expect(assignCommunicationCenterConversation(assignment)).rejects.toMatchObject({code:"FORBIDDEN"});
      await expect(setCommunicationCenterConversationStatus({...target,status:"RESOLVED"})).rejects.toMatchObject({code:"FORBIDDEN"});
    });
    await assignCommunicationCenterConversation(assignment);
    await assignCommunicationCenterConversation(assignment);
    expect(await current()).toMatchObject({assignedToUserId:"sender",assignedByUserId:"admin",status:"OPEN"});
    expect(await audits()).toMatchObject([{actorUserId:"admin",action:"communication.inbox.conversation.assigned",
      beforeJson:{assignedToUserId:null},afterJson:{assignedToUserId:"sender"}}]);
    await setCommunicationCenterConversationStatus({...target,status:"RESOLVED"});
    expect(await current()).toMatchObject({status:"RESOLVED"});
    expect(await audits()).toHaveLength(2);
    await db.userPermissionOverride.update({where:{id:grant.id},data:{effect:"DENY"}});
    await expect(assignCommunicationCenterConversation(assignment)).rejects.toMatchObject({code:"FORBIDDEN"});
    // The old assignment is retained; changing historical grants does not rewrite records.
    expect(await current()).toMatchObject({assignedToUserId:"sender"});
    await assignCommunicationCenterConversation({...target,assignedToUserId:null});
    expect(await current()).toMatchObject({assignedToUserId:null,assignedByUserId:null,assignedAt:null});
    expect(await audits()).toHaveLength(3);
  } finally { await db.userPermissionOverride.delete({where:{id:grant.id}}); }
});

test("assignment and status roll back when the disposable audit writer fails", async () => {
  const {assignCommunicationCenterConversation, setCommunicationCenterConversationStatus} =
    await import("../../lib/communication/inbox/conversation-service");
  const input={tenantId:"club",actorUserId:"admin",conversationId:"audit-rejection"};
  await db.communicationCenterConversation.create({data:{id:input.conversationId,tenantId:"club",channel:"EMAIL"}});
  // This CHECK exists solely on this throwaway in-memory database. It deliberately
  // rejects new audit rows for one synthetic record, not any application data.
  await db.$executeRawUnsafe(`ALTER TABLE "AuditLog" ADD CONSTRAINT synthetic_inbox_audit_rejection CHECK ("entityId" <> 'audit-rejection')`);
  await expect(assignCommunicationCenterConversation({...input,assignedToUserId:"admin"})).rejects.toThrow();
  await expect(setCommunicationCenterConversationStatus({...input,status:"RESOLVED"})).rejects.toThrow();
  expect(await db.communicationCenterConversation.findUnique({where:{id:input.conversationId}})).toMatchObject({assignedToUserId:null,status:"OPEN"});
  expect(await db.auditLog.count({where:{entityId:input.conversationId}})).toBe(0);
});

test("direct shared preview projects only current synthetic scope; actor and out-of-scope counts are not widened", async () => {
  const { POST } = await import("../../app/api/communication/audience/preview/route");
  const personRows = [
    {id:"preview-self",tenantId:"club",userId:"sender",firstName:"Fiktive",lastName:"Eigenperson",dateOfBirth:new Date("1980-01-01")},
    {id:"preview-other",tenantId:"club",userId:"admin",firstName:"Nicht",lastName:"Im Umfang",dateOfBirth:new Date("1980-01-01")},
    {id:"preview-foreign",tenantId:"other",firstName:"Nicht",lastName:"Im Verein",dateOfBirth:new Date("1980-01-01")},
  ];
  await db.person.createMany({data:personRows});
  const previous=state.user;
  state.user={id:"admin",effectiveUserId:"sender",activeTenantId:"club"};
  const request = ids => new Request("https://example.invalid",{method:"POST",body:JSON.stringify({
    context:"DIRECT",includeRecipientDetail:true,audienceSpec:{composition:"UNION",components:[{explicit:{includePersonIds:ids}}]},
  })});
  try {
    await deny("sender",P.COMMUNICATION_CLUB_SEND,async()=>{
      const denied=await POST(request(["preview-self"]));
      expect(denied.status).toBe(403);
      const grant=await db.userPermissionOverride.create({data:{tenantId:"club",userId:"sender",permissionId:P.COMMUNICATION_TEAM_SEND,effect:"ALLOW"}});
      try {
        const visible = await POST(request(["preview-self","preview-other","preview-foreign","nonexistent-id"]));
        expect(visible.status).toBe(200);
        expect(visible.headers.get("cache-control")).toBe("private, no-store");
        const data=await visible.json();
        expect(data).toMatchObject({candidates:1,effective:1,excluded:0,recipients:[{personId:"preview-self",displayName:"Fiktive Eigenperson"}]});
        expect(JSON.stringify(data)).not.toContain("preview-other");
        expect(JSON.stringify(data)).not.toContain("Im Umfang");
        expect(JSON.stringify(data)).not.toContain("preview-foreign");
        const outside = await POST(request(["preview-other","preview-foreign","nonexistent-id"]));
        expect(await outside.json()).toMatchObject({candidates:0,effective:0,excluded:0,recipients:[]});
      } finally { await db.userPermissionOverride.delete({where:{id:grant.id}}); }
    });
  } finally { state.user=previous; }
});

test("actual legacy search, browse and capability endpoints agree on current effective actor and selector context",async()=>{
  const { GET:search }=await import("../../app/api/communication/audience/search/route");
  const { GET:discover }=await import("../../app/api/communication/audience/discover/route");
  const { GET:capabilities }=await import("../../app/api/communication/audience/capabilities/route");
  const prev=state.user;
  state.user={id:"admin",effectiveUserId:"sender",activeTenantId:"club"};
  const request=(context,kind="targetGroup")=>new Request(`https://example.invalid?context=${context}&kind=${kind}&category=${kind}&q=test`);
  try {
    await deny("sender",P.COMMUNICATION_CLUB_SEND,async()=>{
      const team=await db.userPermissionOverride.create({data:{tenantId:"club",userId:"sender",permissionId:P.COMMUNICATION_TEAM_SEND,effect:"ALLOW"}});
      const group=await db.userPermissionOverride.create({data:{tenantId:"club",userId:"sender",permissionId:P.COMMUNICATION_ZIELGRUPPEN_MANAGE,effect:"ALLOW"}});
      try {
        const result=await capabilities(request("DIRECT"));
        expect(result.status).toBe(200);
        expect((await result.json()).capabilities).toMatchObject({persons:true,targetGroups:false,wholeOrganisation:false});
        expect((await search(request("DIRECT"))).status).toBe(403);
        expect((await discover(request("ORGANISATION","team"))).status).toBe(403);
        expect((await search(request("ORGANISATION","team"))).status).toBe(403);
        const target=await capabilities(request("TARGET_GROUP_MANAGEMENT","team"));
        expect((await target.json()).capabilities).toMatchObject({teams:true,wholeOrganisation:false,targetGroups:false});
        const groups=await discover(new Request("https://example.invalid?context=TARGET_GROUP_MANAGEMENT&sources=TARGET_GROUP"));
        expect(groups.status).toBe(200);
        expect((await groups.json()).groups).toEqual([]);
      } finally { await db.userPermissionOverride.deleteMany({where:{id:{in:[team.id,group.id]}}}); }
    });
    state.user={id:"admin",activeTenantId:"club"};
    await deny("admin",P.COMMUNICATION_ZIELGRUPPEN_MANAGE,async()=>{
      expect((await discover(request("TARGET_GROUP_MANAGEMENT","team"))).status).toBe(403);
      expect((await search(request("TARGET_GROUP_MANAGEMENT","team"))).status).toBe(403);
    });
  } finally { state.user=prev; }
});

test("actual stored Zielgruppe preview respects scope, live group permission and separate contact rights",async()=>{
  const { previewZielgruppeRecipients }=await import("../../lib/communication/zielgruppen/preview-service");
  const { EMPTY_ZIELGRUPPE_EDITOR_DEFINITION }=await import("../../lib/communication/zielgruppen/editor-model");
  const previous=state.user;
  state.user={id:"admin",effectiveUserId:"sender",activeTenantId:"club"};
  await db.communicationExternalContact.createMany({data:[
    {id:"group-preview-external",tenantId:"club",emailNormalized:"fictional-external@example.invalid"},
    {id:"group-preview-foreign",tenantId:"other",emailNormalized:"fictional-foreign@example.invalid"},
  ]});
  await db.person.update({where:{id:"preview-self"},data:{email:"fictional-self@example.invalid"}});
  const args={definition:{...EMPTY_ZIELGRUPPE_EDITOR_DEFINITION,
    includePersonIds:["preview-self","preview-other","preview-foreign","nonexistent"],
    includeExternalContactIds:["group-preview-external","group-preview-foreign","nonexistent"]}};
  const group=await db.userPermissionOverride.create({data:{tenantId:"club",userId:"sender",permissionId:P.COMMUNICATION_ZIELGRUPPEN_MANAGE,effect:"ALLOW"}});
  try {
    await deny("sender",P.COMMUNICATION_CLUB_SEND,async()=>{
      const result=await previewZielgruppeRecipients(args);
      expect(result).toMatchObject({candidates:1,effective:1,excluded:0,externalCount:0,recipients:[{personId:"preview-self",displayName:"Fiktive Eigenperson"}]});
      expect(JSON.stringify(result)).not.toMatch(/preview-other|preview-foreign|group-preview-external|example.invalid/);
    });
    const withoutContacts=await previewZielgruppeRecipients(args);
    expect(withoutContacts).toMatchObject({candidates:2,externalCount:0});
    expect(JSON.stringify(withoutContacts)).not.toContain("example.invalid");
    const contacts=await db.userPermissionOverride.create({data:{tenantId:"club",userId:"sender",permissionId:P.PEOPLE_CONTACT_VIEW,effect:"ALLOW"}});
    try {
      const full=await previewZielgruppeRecipients(args);
      expect(full.externalCount).toBe(1);
      expect(full.recipients).toEqual(expect.arrayContaining([
        expect.objectContaining({personId:"preview-self",email:"fictional-self@example.invalid"}),
        expect.objectContaining({externalContactId:"group-preview-external",email:"fictional-external@example.invalid"}),
      ]));
      expect(JSON.stringify(full)).not.toMatch(/preview-foreign|group-preview-foreign|fictional-foreign/);
      await db.userPermissionOverride.update({where:{id:group.id},data:{effect:"DENY"}});
      await expect(previewZielgruppeRecipients(args)).rejects.toThrow("Keine Berechtigung");
    } finally { await db.userPermissionOverride.delete({where:{id:contacts.id}}); }
  } finally {
    await db.userPermissionOverride.delete({where:{id:group.id}});
    state.user=previous;
  }
});

test("legacy group actions independently gate contact classification, search and atomic audited import",async()=>{
  const { searchZielgruppePersonsAction, searchZielgruppeExternalContactsAction, classifyZielgruppeBulkEmailsAction, persistZielgruppeBulkExternalContactsAction } =
    await import("../../app/(admin)/dashboard/communication/zielgruppen/actions");
  const {GET:discover}=await import("../../app/api/communication/audience/discover/route");
  const discoverContacts=()=>discover(new Request("https://example.invalid?context=TARGET_GROUP_MANAGEMENT&sources=EXTERNAL_CONTACT&q=fictional"));
  const discoverPeople=q=>discover(new Request("https://example.invalid?context=TARGET_GROUP_MANAGEMENT&sources=PERSON&q="+encodeURIComponent(q)));
  const previous=state.user;
  state.user={id:"admin",effectiveUserId:"sender",activeTenantId:"club"};
  const group=await db.userPermissionOverride.create({data:{tenantId:"club",userId:"sender",permissionId:P.COMMUNICATION_ZIELGRUPPEN_MANAGE,effect:"ALLOW"}});
  const address="bulk-fictional@example.invalid";
  const input={emails:[address,address.toUpperCase()]};
  try {
    expect(await searchZielgruppePersonsAction("Eigenperson")).toMatchObject({ok:true,data:[{personId:"preview-self",email:null}]});
    expect(await searchZielgruppePersonsAction("fictional-self@example.invalid")).toMatchObject({ok:true,data:[]});
    expect((await (await discoverContacts()).json()).groups).toEqual([]);
    const noEmail=await (await discoverPeople("fictional-self@example.invalid")).json();
    expect(JSON.stringify(noEmail)).not.toContain("preview-self");
    const nameOnly=await (await discoverPeople("Eigenperson")).json();
    expect(JSON.stringify(nameOnly)).toContain("preview-self");
    expect(JSON.stringify(nameOnly)).not.toContain("example.invalid");
    expect(await searchZielgruppeExternalContactsAction("fictional")).toMatchObject({ok:false,message:"Keine Berechtigung."});
    expect(await classifyZielgruppeBulkEmailsAction(address)).toMatchObject({ok:false,message:"Keine Berechtigung."});
    expect(await persistZielgruppeBulkExternalContactsAction(input)).toMatchObject({ok:false,message:"Keine Berechtigung."});
    const read=await db.userPermissionOverride.create({data:{tenantId:"club",userId:"sender",permissionId:P.PEOPLE_CONTACT_VIEW,effect:"ALLOW"}});
    try {
      expect(await searchZielgruppePersonsAction("fictional-self@example.invalid")).toMatchObject({ok:true,data:[{personId:"preview-self",email:"fictional-self@example.invalid"}]});
      const result=await (await discoverContacts()).json();
      expect(result.groups).toEqual(expect.arrayContaining([expect.objectContaining({kind:"external",options:expect.arrayContaining([expect.objectContaining({id:"group-preview-external"})])})]));
      expect(JSON.stringify(result)).not.toContain("group-preview-foreign");
      const matching=await (await discoverPeople("fictional-self@example.invalid")).json();
      expect(JSON.stringify(matching)).toContain("preview-self");
      expect(await classifyZielgruppeBulkEmailsAction(address)).toMatchObject({ok:true,data:[{state:"NEW_EXTERNAL"}]});
      expect(await persistZielgruppeBulkExternalContactsAction(input)).toMatchObject({ok:false,message:"Keine Berechtigung."});
      const manage=await db.userPermissionOverride.create({data:{tenantId:"club",userId:"sender",permissionId:P.PEOPLE_CONTACT_MANAGE,effect:"ALLOW"}});
      try {
        expect(await persistZielgruppeBulkExternalContactsAction({emails:["not-an-email",address]})).toMatchObject({ok:false,message:"Bitte ungültige E-Mail-Adressen korrigieren."});
        expect(await db.communicationExternalContact.count({where:{tenantId:"club",emailNormalized:address}})).toBe(0);
        const first=await persistZielgruppeBulkExternalContactsAction(input);
        expect(first).toMatchObject({ok:true,data:{externalContactIds:[expect.any(String)],personIds:[]}});
        expect(await persistZielgruppeBulkExternalContactsAction(input)).toEqual(first);
        const id=first.data.externalContactIds[0];
        const audits=await db.auditLog.findMany({where:{entityId:id,action:"communication.externalContact.created"}});
        expect(audits).toHaveLength(1);
        expect(audits[0]).toMatchObject({tenantId:"club",actorUserId:"admin",afterJson:{sourceKey:"ZIELGRUPPEN_BULK"}});
        expect(JSON.stringify(audits)).not.toContain(address);
        await db.communicationExternalContact.update({where:{id},data:{status:"ARCHIVED"}});
        expect(await persistZielgruppeBulkExternalContactsAction({emails:["rollback-fictional@example.invalid",address]})).toMatchObject({ok:false});
        expect(await db.communicationExternalContact.count({where:{tenantId:"club",emailNormalized:"rollback-fictional@example.invalid"}})).toBe(0);
        expect(await db.communicationExternalContact.findUnique({where:{id}})).toMatchObject({status:"ARCHIVED"});
        await db.userPermissionOverride.update({where:{id:manage.id},data:{effect:"DENY"}});
        expect(await persistZielgruppeBulkExternalContactsAction({emails:["denied-fictional@example.invalid"]})).toMatchObject({ok:false,message:"Keine Berechtigung."});
      } finally { await db.userPermissionOverride.delete({where:{id:manage.id}}); }
    } finally { await db.userPermissionOverride.delete({where:{id:read.id}}); }
  } finally { await db.userPermissionOverride.delete({where:{id:group.id}}); state.user=previous; }
});
