import {recoverSponsorRecordStatus,sponsorRecoveryNamespace} from "@/lib/communication/sponsor/sponsor-record-status-recovery";
import { handleSponsorRecordCommand } from "@/lib/communication/sponsor/sponsor-record-command";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import {
  loadSponsorMessageRecipientsAction,
  reviewSponsorRecordDraftAction,
} from "@/lib/communication/sponsor/sponsor-record-composer-actions";
import { dispatchReservedSponsorRecordAttempt } from "@/lib/communication/sponsor/sponsor-record-delivery-dispatch";
import { deliverSponsorRecordBatch } from "@/lib/communication/sponsor/sponsor-record-delivery-batch";
import { RECORD_CONFIRMATION_WINDOW_MS } from "@/lib/communication/record-delivery-confirmation";
import { previewSponsorRecordDelivery, reserveSponsorRecordDelivery } from "@/lib/communication/sponsor/sponsor-record-delivery-reservation";

// The profile stops at review. Exercise the internal reservation separately,
// without adding a send action or providing any mail transport.
const db = vi.hoisted(() => ({
  auth: vi.fn(), sender: vi.fn(), transaction: vi.fn(),
  member: vi.fn(), sponsor: vi.fn(), freshSponsor: vi.fn(),
  roles: vi.fn(), overrides: vi.fn(), freshMember: vi.fn(),
  inbound: vi.fn(), defaults: vi.fn(), thread: vi.fn(), existing: vi.fn(), create: vi.fn(),
}));
vi.mock("@/auth", () => ({ auth: db.auth }));
vi.mock("@/lib/tenants/active-tenant", () => ({ getActiveTenant: async () => ({id:"club-a", key:"a"}) }));
vi.mock("@/lib/db/prisma", () => ({ prisma: {
  $transaction: db.transaction,
  tenantMembership: { findFirst: db.member },
  sponsorOrganisation: { findFirst: db.sponsor },
} }));
vi.mock("@/lib/permissions/active-render-membership", () => ({
  getActiveRenderMembership: () => { throw new Error("No render cache for deliveries"); },
}));
vi.mock("@/lib/permissions/request-effective-permissions", () => ({
  getRequestEffectivePermissions: async () => ({ tenant: grants, platform: [] }),
}));
vi.mock("@/lib/sponsoring/sponsor-authorization", () => ({
  requireSponsorAudienceSelect: async () => ({ canManageSponsorData: true }),
}));
vi.mock("@/lib/communication/attachment-service", () => ({
  validateOutboundAttachmentSelection: async ({ attachmentIds }: {attachmentIds: string[]}) => {
    expect(attachmentIds).toEqual([]);
    return [];
  },
}));
vi.mock("@/lib/communication/email-sender-service", () => ({ resolveTenantEmailSender: db.sender }));

const grants = [PERMISSIONS.SPONSORING_MANAGE, PERMISSIONS.COMMUNICATION_INBOX_REPLY];
const identity = {tenantId:"club-a", actorUserId:"actor-a"};
const user = {id:identity.actorUserId, activeTenantId:identity.tenantId};
const company = "company@example.test";
const billing = "billing@example.test";
const contact = {
  id:"contact-a", firstName:"Alex", lastName:"Fixture", email:company.toUpperCase(),
  personId:null, communicationPreferences:[],
};
const sponsor = { id:"sponsor-a", companyEmail:company, invoiceEmail:billing, contacts:[contact] };
const draft = {selectedEmails:[company, billing], subject:" Sponsor ", bodyText:" Guten Tag\r\nDanke. "};
const request = {
  ...identity, ...draft, tenantKey:"a", sponsorOrganisationId:sponsor.id,
  attachmentIds:[], idempotencyKey:"sponsor-record-fixture-001",
};
const tx = {
  tenantMembership:{findFirst:db.freshMember},
  userRole:{findMany:db.roles, count:async () => 0},
  userPermissionOverride:{findMany:db.overrides},
  sponsorOrganisation:{findFirst:db.freshSponsor},
  tenantCommunicationSenderIdentity:{findMany:db.defaults},
  communicationThread:{upsert:db.thread},
  communicationMessage:{findFirst:db.inbound, findMany:db.existing, createMany:db.create},
};

describe("sponsor profile recipient selection through draft reservation", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubEnv("EMAIL_INBOUND_DOMAIN", "reply.example.test");
    db.auth.mockResolvedValue({user});
    db.transaction.mockImplementation(async (fn, options) => {
      expect(options).toEqual({isolationLevel:"Serializable"});
      return fn(tx);
    });
    db.member.mockResolvedValue({id:"member-a"});
    db.freshMember.mockResolvedValue({id:"member-a"});
    db.roles.mockResolvedValue([{
      userId:user.id, tenantId:identity.tenantId,
      role:{rolePermissions:grants.map(key => ({permission:{key, scope:"TENANT"}}))},
    }]);
    db.overrides.mockResolvedValue([]);
    db.sponsor.mockResolvedValue(sponsor);
    db.freshSponsor.mockResolvedValue(sponsor);
    db.sender.mockResolvedValue({
      providerStatus:"VERIFIED", source:"TENANT", senderIdentityId:"sender-a", displayName:"Club",
      emailAddress:"club@example.test", formattedFrom:"Club <club@example.test>",
    });
    db.defaults.mockResolvedValue([{
      id:"sender-a", tenantId:identity.tenantId, scopeKind:"TENANT_WIDE",
      displayName:"Club", emailAddress:"club@example.test",
    }]);
    db.thread.mockResolvedValue({id:"thread-a"});
    db.existing.mockResolvedValue([]);
    db.create.mockResolvedValue({count:2});
  });
  afterEach(() => vi.unstubAllEnvs());

  async function review() {
    const selection = await loadSponsorMessageRecipientsAction(identity, sponsor.id);
    expect(selection).toMatchObject({ok:true, excludedCount:0});
    if (!selection.ok) throw new Error("Expected a permitted selection");
    expect(selection.candidates).toHaveLength(2);
    expect(selection.candidates).toEqual(expect.arrayContaining([
      {email:company, labels:expect.arrayContaining(["Firmen-E-Mail","Alex Fixture"])},
      {email:billing, labels:["Rechnungs-E-Mail"]},
    ]));
    expect(await reviewSponsorRecordDraftAction(identity, sponsor.id, draft)).toEqual({
      ok:true, recipients:[company, billing], subject:"Sponsor", bodyText:"Guten Tag\nDanke.",
    });
    expect(db.sender).not.toHaveBeenCalled();
    expect(db.thread).not.toHaveBeenCalled();
    expect(db.create).not.toHaveBeenCalled();
  }

  it("deduplicates sources and reserves one private draft per selected address", async () => {
    await review();
    expect(await reserveSponsorRecordDelivery(request)).toMatchObject({
      kind:"RESERVED", attempts:[{recipient:billing,status:"DRAFT"},{recipient:company,status:"DRAFT"}],
    });
    expect(db.freshSponsor).toHaveBeenLastCalledWith(expect.objectContaining({
      where:{tenantId:identity.tenantId, id:sponsor.id, status:"ACTIVE"},
    }));
    const rows = db.create.mock.calls[0]![0].data;
    expect(rows).toHaveLength(2);
    expect(rows[0].replyToAddress).toBeTruthy();
    expect(rows[0].replyToAddress).not.toBe(rows[1].replyToAddress);
    expect(rows).toMatchObject([billing,company].map(email => ({
      toAddresses:[email], subject:"Sponsor", bodyText:"Guten Tag\nDanke.", status:"DRAFT",
      tenantId:identity.tenantId, createdByUserId:user.id, threadId:"thread-a",
    })));
  });

  it("denies a switched account before loading or reviewing an old tab's recipients", async () => {
    await review();
    db.auth.mockResolvedValue({user:{...user, id:"actor-b"}});
    const denied = { ok:false, accessDenied:true };
    expect(await loadSponsorMessageRecipientsAction(identity, sponsor.id)).toMatchObject(denied);
    expect(await reviewSponsorRecordDraftAction(identity, sponsor.id, draft)).toMatchObject(denied);
    expect(db.transaction).toHaveBeenCalledTimes(2);
    expect(db.sponsor).toHaveBeenCalledOnce();
    expect(db.freshSponsor).toHaveBeenCalledOnce();
  });

  it("withdraws an opted-out duplicate from both the picker and pending draft review", async () => {
    await review();
    const current = {...sponsor, contacts:[{...contact, communicationPreferences:[{id:"opt-out"}]}]};
    db.freshSponsor.mockResolvedValue(current);
    db.sponsor.mockResolvedValue(current);
    expect(await loadSponsorMessageRecipientsAction(identity, sponsor.id)).toEqual({
      ok:true, candidates:[{email:billing, labels:["Rechnungs-E-Mail"]}], excludedCount:1,
    });
    const stale = await reviewSponsorRecordDraftAction(identity, sponsor.id, draft);
    expect(stale.ok).toBe(false);
    expect(JSON.stringify(stale)).not.toContain(company);
    expect(db.sender).not.toHaveBeenCalled();
    expect(db.create).not.toHaveBeenCalled();
  });

  const replyToMessageId = "record-inbound-" + "a".repeat(64);
  const parent = {fromAddress:company, messageIdHeader:"inbound@example.test", threadId:"thread-a"};
  const reply = {replyToMessageId, selectedEmails:[company]};

  async function reviewReply() {
    db.inbound.mockResolvedValue(parent);
    db.existing.mockImplementation(async ({where}) =>
      where.messageIdHeader ? [{id:replyToMessageId}] : []);
    const picker = await loadSponsorMessageRecipientsAction(identity, sponsor.id, replyToMessageId);
    expect(picker.ok && picker.candidates.map(row => row.email)).toEqual([company]);
    expect(await reviewSponsorRecordDraftAction(identity, sponsor.id, {...draft, ...reply}))
      .toMatchObject({ok:true, recipients:[company]});
    expect(db.inbound).toHaveBeenLastCalledWith(expect.objectContaining({where:expect.objectContaining({
      id:replyToMessageId, tenantId:identity.tenantId, status:"RECEIVED", direction:"INBOUND",
      thread:{tenantId:identity.tenantId, targetType:"SPONSOR_ORGANISATION", targetId:sponsor.id},
    })}));
  }

  it("uses only the reviewed inbound sender and one canonical parent for a reply", async () => {
    await reviewReply();
    db.create.mockResolvedValue({count:1});
    expect(await reserveSponsorRecordDelivery({...request, ...reply})).toMatchObject({
      kind:"RESERVED", attempts:[{recipient:company, status:"DRAFT"}],
    });
    expect(db.create.mock.calls[0]![0].data).toMatchObject([{
      threadId:"thread-a", toAddresses:[company],
      inReplyTo:"<inbound@example.test>", references:["<inbound@example.test>"],
    }]);
  });

  it("declines a replaced sender or ambiguous parent even after successful reply review", async () => {
    await reviewReply();
    db.inbound.mockResolvedValueOnce({...parent, fromAddress:billing});
    await expect(reserveSponsorRecordDelivery({...request, ...reply})).rejects.toMatchObject({code:"INVALID_INPUT"});
    db.existing.mockResolvedValueOnce([{id:replyToMessageId},{id:"another-receipt"}]);
    await expect(reserveSponsorRecordDelivery({...request, ...reply})).rejects.toMatchObject({code:"INVALID_INPUT"});
    expect(db.thread).not.toHaveBeenCalled();
    expect(db.create).not.toHaveBeenCalled();
  });

  const reviewKey = Buffer.alloc(32, 19);
  async function reviewedDelivery(input: Parameters<typeof previewSponsorRecordDelivery>[0] = request) {
    const preview = await previewSponsorRecordDelivery(input,reviewKey);
    if (preview.kind !== "PREVIEW") throw Error("Expected a delivery preview");
    return {intent:"SEND" as const, transport:vi.fn(), reviewKey, confirmation:preview.confirmation};
  }

  const profileDraft = {...draft,draftId:request.idempotencyKey,attachmentIds:[]};
  it("restores only counts after reload, including pending and partially accepted attempts",async()=>{
    const preview = await previewSponsorRecordDelivery(request,reviewKey);
    if(preview.kind!=="PREVIEW") throw Error("Expected preview");
    const handle = {draftId:profileDraft.draftId,total:2,statusReceipt:preview.statusReceipt};
    const recover = (extra={}) => recoverSponsorRecordStatus(identity,sponsor.id,{...handle,...extra},reviewKey);
    expect(await recover()).toEqual({kind:"UNAVAILABLE"});
    expect(db.thread).not.toHaveBeenCalled();
    await reserveSponsorRecordDelivery(request,{key:reviewKey,token:preview.confirmation});
    const rows = db.create.mock.calls[0]![0].data.map((row:Record<string,unknown>)=>({...row,attachmentLinks:[]}));
    db.existing.mockResolvedValue(rows);
    db.inbound.mockResolvedValue(rows[0]);
    expect(await recover()).toEqual({kind:"STATUS_ONLY",total:2,unclaimed:2,accepted:0,unresolved:0});
    expect(db.inbound).toHaveBeenLastCalledWith(expect.objectContaining({where:expect.objectContaining({
      tenantId:identity.tenantId,createdByUserId:identity.actorUserId,id:rows[0].id,provider:"resend",
      direction:"OUTBOUND",channel:"EMAIL",thread:{tenantId:identity.tenantId,targetType:"SPONSOR_ORGANISATION",targetId:sponsor.id},
    })}));
    Object.assign(rows[0],{status:"SENT",sentAt:new Date(),providerMessageId:"receipt-a"});
    Object.assign(rows[1],{status:"QUEUED"});
    expect(await recover()).toEqual({kind:"STATUS_ONLY",total:2,unclaimed:0,accepted:1,unresolved:1});
    Object.assign(rows[1],{status:"DELIVERED",sentAt:new Date(),providerMessageId:"receipt-b"});
    expect(await recover()).toEqual({kind:"STATUS_ONLY",total:2,unclaimed:0,accepted:2,unresolved:0});
    for (const changed of [{subject:"Replaced"},{bodyText:"Replaced"},{providerMessageId:"same-id"}]){
      const original=rows.map((r:object)=>({...r}));
      for(const row of rows) Object.assign(row,changed);
      expect(await recover()).toEqual({kind:"UNAVAILABLE"});
      rows.forEach((row:object,i:number)=>Object.assign(row,original[i]));
    }
    expect(await recover({total:1})).toEqual({kind:"UNAVAILABLE"});
    expect(await recover({draftId:"different-draft-id"})).toEqual({kind:"UNAVAILABLE"});
    expect(await recoverSponsorRecordStatus(identity,sponsor.id,handle,Buffer.alloc(32,7))).toEqual({kind:"UNAVAILABLE"});
    db.roles.mockResolvedValue([]);
    db.existing.mockClear();
    expect(await recover()).toEqual({kind:"REJECTED",accessDenied:true});
    expect(db.existing).not.toHaveBeenCalled();
    expect(db.create).toHaveBeenCalledOnce();
    expect(db.thread).toHaveBeenCalledOnce();
  });

  it("preserves reply binding and refuses a rewritten or missing parent on restoration",async()=>{
    await reviewReply();
    const response={...request,...reply};
    const preview=await previewSponsorRecordDelivery(response,reviewKey);
    if(preview.kind!=="PREVIEW") throw Error("Expected reply preview");
    db.create.mockResolvedValue({count:1});
    await reserveSponsorRecordDelivery(response,{key:reviewKey,token:preview.confirmation});
    const first={...db.create.mock.calls[0]![0].data[0],attachmentLinks:[]};
    db.existing.mockImplementation(async ({where})=>where.messageIdHeader?[{id:replyToMessageId}]:[first]);
    db.inbound.mockImplementation(async ({where})=>where.id===replyToMessageId?parent:first);
    const handle={draftId:request.idempotencyKey,total:1,statusReceipt:preview.statusReceipt};
    const recover=(extra={})=>recoverSponsorRecordStatus(identity,sponsor.id,{...handle,...extra},reviewKey);
    expect(await recover({replyToMessageId})).toEqual({kind:"STATUS_ONLY",total:1,accepted:0,unresolved:0,unclaimed:1});
    expect(await recover()).toEqual({kind:"UNAVAILABLE"});
    first.inReplyTo="<different@example.test>";
    expect(await recover({replyToMessageId})).toEqual({kind:"UNAVAILABLE"});
    expect(db.create).toHaveBeenCalledOnce();
  });

  it("keeps reload receipts separate from send proof, account, tenant and record",async()=>{
    const preview=await previewSponsorRecordDelivery(request,reviewKey);
    if(preview.kind!=="PREVIEW") throw Error("Expected preview");
    const receipt=preview.statusReceipt;
    expect(receipt).toMatch(/^s1\.\d{13}\.[a-f0-9]{64}$/);
    const handle={draftId:profileDraft.draftId,total:2,statusReceipt:receipt};
    const recover=(extra={})=>recoverSponsorRecordStatus(identity,sponsor.id,{...handle,...extra},reviewKey);
    expect(new Set([sponsorRecoveryNamespace(identity,sponsor.id),
      sponsorRecoveryNamespace({...identity,actorUserId:"b"},sponsor.id),
      sponsorRecoveryNamespace({...identity,tenantId:"b"},sponsor.id),
      sponsorRecoveryNamespace(identity,"b")]).size).toBe(4);
    const clock=vi.spyOn(Date,"now");
    try{
      // Even when the receipt expiry lies inside the last ten minutes.
      clock.mockReturnValue(Number(receipt.slice(3,16))-1);
      await expect(reserveSponsorRecordDelivery(request,{key:reviewKey,token:receipt.slice(3)})).rejects.toThrow();
      clock.mockReturnValue(Number(receipt.slice(3,16)));
      db.auth.mockClear();
      expect(await recover()).toEqual({kind:"UNAVAILABLE"});
      expect(db.auth).not.toHaveBeenCalled();
    } finally {clock.mockRestore()}
    for(const extra of [{action:"SEND"},{selectedEmails:[billing]},{statusReceipt:preview.confirmation},
      {confirmation:preview.confirmation},{actorUserId:"a"},{total:0},{total:26},{total:1.5},
      {attachmentIds:[]},{replyToMessageId},{draftId:"!"},{bodyText:"private"}]){
      expect(await recover(extra)).toEqual({kind:"UNAVAILABLE"});
    }
    expect(db.auth).not.toHaveBeenCalled();
    db.auth.mockResolvedValue({user:{...user,activeTenantId:"tenant-b"}});
    expect(await recover()).toEqual({kind:"REJECTED",accessDenied:true});
    expect(db.create).not.toHaveBeenCalled();
    expect(db.thread).not.toHaveBeenCalled();
  });

  it("never trusts authority, internal comments, sender or delivery dependencies from a request",async()=>{
    const transport=vi.fn();
    for(const extra of [
      {tenantId:"club-b"},{actorUserId:"actor-b"},{sponsorId:"other"},{isAdmin:true},
      {sender:"someone@example.test"},{reviewKey:"secret"},{transport:true},
      {internalComment:"staff only"},{confirmation:"x"},{attachmentIds:["a","a"]},
      {selectedEmails:[company, billing],replyToMessageId},{action:"send"},
    ]) {
      expect(await handleSponsorRecordCommand(identity,sponsor.id,{...profileDraft,action:"PREVIEW",...extra},
        {reviewKey,transport})).toEqual({kind:"REJECTED"});
    }
    expect(db.auth).not.toHaveBeenCalled();
    expect(db.transaction).not.toHaveBeenCalled();
    expect(transport).not.toHaveBeenCalled();
  });

  it("binds the preview, send and status commands to the current signed-in account",async()=>{
    const transport=vi.fn();
    const command=(action:string,extra={})=>handleSponsorRecordCommand(identity,sponsor.id,
      {...profileDraft,action,...extra},{reviewKey,transport});
    const preview=await command("PREVIEW");
    if (preview.kind!=="PREVIEW") throw Error("Expected authorized preview");
    expect(preview).toMatchObject({recipients:[billing,company],subject:"Sponsor",bodyText:"Guten Tag\nDanke.",files:[]});
    for(const invalid of [null,{user:{...user,id:"actor-b"}},{user:{...user,activeTenantId:"club-b"}},
      {user:{...user,isImpersonating:true}},{user:{...user,effectiveUserId:"actor-b"}}]){
      db.auth.mockResolvedValue(invalid);
      expect(await command("PREVIEW")).toEqual({kind:"REJECTED",accessDenied:true});
      expect(await command("STATUS")).toEqual({kind:"REJECTED",accessDenied:true});
      expect(await command("SEND",{confirmation:preview.confirmation})).toEqual({kind:"REJECTED",accessDenied:true});
    }
    expect(db.transaction).toHaveBeenCalledOnce();
    expect(db.thread).not.toHaveBeenCalled();
    expect(transport).not.toHaveBeenCalled();
  });

  it("distinguishes actual access revocation from a changed sender or failed read",async()=>{
    const read = () => handleSponsorRecordCommand(identity,sponsor.id,
      {...profileDraft,action:"PREVIEW"},{reviewKey});
    db.defaults.mockResolvedValueOnce([]);
    expect(await read()).toEqual({kind:"REJECTED"});
    db.freshMember.mockRejectedValueOnce(new Error("temporary database failure"));
    expect(await read()).toEqual({kind:"REJECTED"});
    db.roles.mockResolvedValue([]);
    expect(await read()).toEqual({kind:"REJECTED",accessDenied:true});
    db.member.mockResolvedValue(null);
    expect(await read()).toEqual({kind:"REJECTED",accessDenied:true});
    expect(db.thread).not.toHaveBeenCalled();
  });

  it("accepts only the exact confirmed message and server context before the first write",async()=>{
    const delivery = await reviewedDelivery();
    expect(db.thread).not.toHaveBeenCalled();
    expect(db.create).not.toHaveBeenCalled();
    expect(delivery.confirmation).toMatch(/^[0-9]{13}[.][a-f0-9]{64}$/);
    for(const changed of [
      {subject:"Another subject"}, {bodyText:"Changed"}, {idempotencyKey:"different-request-id-123"},
      {selectedEmails:[company]}, {tenantKey:"other-key"},
      // The synthetic DB deliberately still returns the same membership.
      {tenantId:"club-b"}, {actorUserId:"actor-b"},
    ]){
      await expect(deliverSponsorRecordBatch({...request,...changed},delivery)).rejects.toMatchObject({
        code:expect.stringMatching(/^(INVALID_INPUT|SEND_FORBIDDEN)$/),
      });
    }
    for (const changed of [
      {reviewKey:Buffer.alloc(32,22)}, {confirmation:"invalid"},
      {confirmation:delivery.confirmation.slice(0,-1)+(delivery.confirmation.endsWith("0")?"1":"0")},
    ]) {
      await expect(deliverSponsorRecordBatch(request,{...delivery,...changed}))
        .rejects.toMatchObject({code:"INVALID_INPUT"});
    }
    for (const changed of [{confirmation:""},{reviewKey:new Uint8Array(0)}]) {
      expect(await deliverSponsorRecordBatch(request,{...delivery,...changed})).toEqual({kind:"REJECTED"});
    }
    expect(db.thread).not.toHaveBeenCalled();
    expect(db.create).not.toHaveBeenCalled();
    expect(delivery.transport).not.toHaveBeenCalled();
  });

  it("rechecks expiry under the reservation lock and refuses old and future proofs",async()=>{
    const now = vi.spyOn(Date,"now");
    try {
      const epoch = 1_800_000_000_000;
      now.mockReturnValue(epoch);
      const delivery = await reviewedDelivery();
      for (const time of [epoch-1,epoch+RECORD_CONFIRMATION_WINDOW_MS]){
        now.mockReturnValue(time);
        await expect(deliverSponsorRecordBatch(request,delivery)).rejects.toMatchObject({code:"INVALID_INPUT"});
      }
      expect(db.thread).not.toHaveBeenCalled();
      expect(delivery.transport).not.toHaveBeenCalled();
    } finally { now.mockRestore(); }
  });

  it("requires a new review if a still-valid club identity replaces the original",async()=>{
    const delivery = await reviewedDelivery();
    const identity = {id:"sender-b", tenantId:"club-a", scopeKind:"TENANT_WIDE",
      displayName:"Club", emailAddress:"club@example.test"};
    db.defaults.mockResolvedValue([identity]);
    db.sender.mockResolvedValue({...identity,senderIdentityId:identity.id,source:"TENANT",
      providerStatus:"VERIFIED",formattedFrom:"Club <club@example.test>"});
    await expect(deliverSponsorRecordBatch(request,delivery)).rejects.toMatchObject({code:"INVALID_INPUT"});
    expect(db.thread).not.toHaveBeenCalled();
    expect(delivery.transport).not.toHaveBeenCalled();
  });

  it("rejects a changed parent receipt even when the intended address stays the same",async()=>{
    await reviewReply();
    const input = {...request,...reply};
    const delivery = await reviewedDelivery(input);
    db.inbound.mockResolvedValue({...parent, messageIdHeader:"updated@example.test"});
    await expect(deliverSponsorRecordBatch(input,delivery)).rejects.toMatchObject({code:"INVALID_INPUT"});
    expect(db.thread).not.toHaveBeenCalled();
    expect(delivery.transport).not.toHaveBeenCalled();
  });

  it("checks duplicate origins past the visible page for a full 25-recipient selection", async () => {
    const contacts = Array.from({length:500}, (_, index) => ({
      ...contact, id:"contact-"+index, email:"s"+index+"@example.test",
    }));
    const current = {...sponsor, contacts};
    const selectedEmails = [company, billing, ...contacts.slice(0,23).map(row => row.email)];
    db.freshSponsor.mockResolvedValue(current);
    db.sponsor.mockResolvedValue(current);
    const picker = await loadSponsorMessageRecipientsAction(identity, sponsor.id);
    expect(picker.ok && picker.candidates.length).toBe(502);
    expect(await reviewSponsorRecordDraftAction(identity, sponsor.id, {...draft, selectedEmails}))
      .toMatchObject({ok:true, recipients:selectedEmails});

    // The last contact now also owns the selected company address and opts out.
    db.freshSponsor.mockResolvedValue({
      ...current,
      contacts:[...contacts.slice(0,499), {...contact, id:"contact-499", communicationPreferences:[{id:"off"}]}],
    });
    await expect(reserveSponsorRecordDelivery({...request, selectedEmails}))
      .rejects.toMatchObject({code:"SEND_FORBIDDEN"});
    expect(db.thread).not.toHaveBeenCalled();
    expect(db.create).not.toHaveBeenCalled();
  });

  it("blocks even the still-eligible billing draft when a sibling opts out after reservation", async () => {
    await review();
    expect(await reserveSponsorRecordDelivery(request)).toMatchObject({kind:"RESERVED"});
    const first = db.create.mock.calls[0]![0].data[0];
    expect(first.toAddresses).toEqual([billing]);
    db.existing.mockClear();
    db.freshSponsor.mockResolvedValue({
      ...sponsor, contacts:[{...contact, communicationPreferences:[{id:"opt-out"}]}],
    });
    const transport = vi.fn();
    await expect(dispatchReservedSponsorRecordAttempt({...request, attemptId:first.id}, transport))
      .rejects.toMatchObject({code:"TARGET_NOT_FOUND"});
    expect(db.existing).not.toHaveBeenCalled();
    expect(transport).not.toHaveBeenCalled();
  });

  it.each([
    ["membership revoked", () => db.freshMember.mockResolvedValue(null)],
    ["reply permission denied", () => db.overrides.mockResolvedValue([{
      userId:user.id, effect:"DENY",
      permission:{key:PERMISSIONS.COMMUNICATION_INBOX_REPLY, scope:"TENANT", grantableByAdmin:true},
    }])],
    ["sponsor archived", () => db.freshSponsor.mockResolvedValue(null)],
    ["billing address changed", () => db.freshSponsor.mockResolvedValue({...sponsor, invoiceEmail:"new@example.test"})],
    ["duplicate contact opted out", () => db.freshSponsor.mockResolvedValue({
      ...sponsor, contacts:[{...contact, communicationPreferences:[{id:"opt-out"}]}],
    })],
    ["contact linked to a person", () => db.freshSponsor.mockResolvedValue({
      ...sponsor, contacts:[{...contact, personId:"person-a"}],
    })],
  ] as const)("blocks the entire reservation after review when %s", async (_, change) => {
    await review();
    // Keep request-level evidence stale. The transactional check must decide.
    change();
    await expect(reserveSponsorRecordDelivery(request)).rejects.toMatchObject({code:"SEND_FORBIDDEN"});
    expect(db.sender).toHaveBeenCalledOnce();
    expect(db.existing).not.toHaveBeenCalled();
    expect(db.thread).not.toHaveBeenCalled();
    expect(db.create).not.toHaveBeenCalled();
  });
});
