import { createHash } from "node:crypto";
import { documentStamp } from "@/lib/communication/record-document-set";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dispatchReviewedRecordDeliveryAttempt } from "@/lib/communication/record-delivery-dispatch";
import { planRecordDelivery } from "@/lib/communication/record-delivery-plan";
import { dispatchReservedSponsorRecordAttempt } from "@/lib/communication/sponsor/sponsor-record-delivery-dispatch";

const mocks = vi.hoisted(() => ({
  files:vi.fn(), review: vi.fn(), sender: vi.fn(), read: vi.fn(), guard: vi.fn(), defaults: vi.fn(),
  claim: vi.fn(), confirm: vi.fn(), transaction: vi.fn(), transport: vi.fn(), audit:vi.fn(),
}));
vi.mock("@/lib/communication/sponsor/sponsor-record-message-review", () => ({ reviewSponsorRecordMessage: mocks.review }));
vi.mock("@/lib/communication/email-sender-service", () => ({ resolveTenantEmailSender: mocks.sender }));
vi.mock("@/lib/audit/audit-record",()=>({writeAuditRecord:mocks.audit}));
vi.mock("@/lib/communication/sponsor/sponsor-record-delivery-guard",()=>({canClaimSponsorRecordDelivery:mocks.guard}));
vi.mock("@/lib/db/prisma", () => ({ prisma: {
  $transaction: mocks.transaction, communicationMessage: { updateMany: mocks.confirm },
} }));
const scope = { tenantId: "club-a", targetType: "SPONSOR_ORGANISATION" as const, targetId: "sponsor-a", actorUserId: "actor-a" };
const request = {
  tenantId: scope.tenantId, tenantKey: "a", actorUserId: scope.actorUserId,
  sponsorOrganisationId: scope.targetId, idempotencyKey: "valid-request-id-123",
  selectedEmails: ["b@example.com", "a@example.com"], subject: "Hello", bodyText: "Question", attachmentIds: [],
};
const reviewed = {
  kind: "REVIEWED", ...scope, subject: request.subject, bodyText: request.bodyText,
  recipients: request.selectedEmails.map(email => ({email})), attachmentIds: [],
};
const formattedFrom = "Club <club@example.com>";
const plan = planRecordDelivery({ ...scope, idempotencyKey: request.idempotencyKey,
  subject: request.subject, bodyText: request.bodyText, formattedFrom, recipients: request.selectedEmails });
const [first, second] = plan.attempts;
const input = { ...request, attemptId: first.id };
const tx = {
  communicationAttachment:{findMany:mocks.files},
  tenantCommunicationSenderIdentity:{findMany:mocks.defaults},
  communicationMessage: { findMany: mocks.read, updateMany: (query:{where:{status:string}})=>query.where.status==="DRAFT"?mocks.claim(query):mocks.confirm(query) },
};
type Row = {
  id: string; threadId:string; direction: string; channel: string; status: string; createdByUserId: string;
  subject: string; bodyText: string; fromAddress: string; toAddresses: string[]; provider: string;
  attachments?:unknown; attachmentLinks: unknown[]; replyToAddress: string; providerMessageId: string | null; providerEventId:string|null; messageIdHeader:string|null; sentAt: Date | null;
};
let rows: Row[];

describe("record delivery dispatch: no real transport, one scoped claim", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubEnv("EMAIL_INBOUND_DOMAIN", "reply.example.com");
    mocks.review.mockResolvedValue(reviewed);
    mocks.sender.mockResolvedValue({providerStatus:"VERIFIED",source:"TENANT",senderIdentityId:"identity-a",displayName:"Club",emailAddress:"club@example.com",formattedFrom});
    rows = plan.attempts.map((attempt, i) => ({
      id: attempt.id, threadId:"thread-a", direction:"OUTBOUND", channel:"EMAIL", status:"DRAFT",
      createdByUserId:scope.actorUserId, subject:plan.subject, bodyText:plan.bodyText,
      fromAddress:formattedFrom, toAddresses:[attempt.email], provider:"resend", attachmentLinks:[],
      replyToAddress:"reply+sce2-" + String(i+1).repeat(48) + "@reply.example.com",
      providerMessageId:null, providerEventId:null, messageIdHeader:null, sentAt:null,
    }));
    mocks.read.mockImplementation(async () => rows.map(row=>({...row})));
    mocks.guard.mockResolvedValue(true);
    mocks.defaults.mockResolvedValue([{id:"identity-a",tenantId:"club-a",scopeKind:"TENANT_WIDE",displayName:"Club",emailAddress:"club@example.com"}]);
    mocks.transaction.mockImplementation(async fn => {
      const snapshot = rows.map(row=>({...row}));
      try{return await fn(tx)}catch(error){rows=snapshot;throw error}
    });
    mocks.claim.mockImplementation(async ({where}) => {
      const row = rows.find(r => r.id === where.id && r.status === where.status);
      if (!row) return {count:0};
      row.status = "QUEUED";
      return {count:1};
    });
    mocks.confirm.mockImplementation(async ({where,data}) => {
      const row = rows.find(r => r.id === where.id && r.status === where.status);
      if (!row) return {count:0};
      Object.assign(row,data);
      return {count:1};
    });
    mocks.transport.mockResolvedValue({provider:"resend",providerMessageId:"provider-id-123"});
  });
  afterEach(() => vi.unstubAllEnvs());

  it("rejects an attached plan at the shared text-only transport boundary, before a claim",async()=>{
    const documents=planRecordDelivery({...scope,idempotencyKey:request.idempotencyKey,subject:request.subject,bodyText:request.bodyText,
      formattedFrom,recipients:request.selectedEmails,attachmentIds:["file-a"]});
    await expect(dispatchReviewedRecordDeliveryAttempt({scope,plan:documents,attemptId:documents.attempts[0]!.id,
      validateTarget:mocks.guard,transport:mocks.transport})).rejects.toMatchObject({code:"INVALID_INPUT"});
    expect(mocks.transaction).not.toHaveBeenCalled();
    expect(mocks.transport).not.toHaveBeenCalled();
  });

  it("commits the exact singleton claim before a trusted transport and stores acceptance", async () => {
    const result = await dispatchReservedSponsorRecordAttempt(input, mocks.transport);
    expect(result).toEqual({kind:"ACCEPTED",status:"SENT"});
    expect(mocks.review).toHaveBeenCalledWith(input);
    expect(mocks.transaction.mock.calls[0]![1]).toEqual({isolationLevel:"Serializable"});
    expect(mocks.read.mock.calls[0]![0].where).toEqual({
      tenantId:"club-a",thread:{tenantId:"club-a",targetType:"SPONSOR_ORGANISATION",targetId:"sponsor-a"},
      id:{startsWith:plan.batchPrefix},
    });
    expect(mocks.guard).toHaveBeenCalledExactlyOnceWith(tx,{...scope,tenantKey:"a"},["a@example.com","b@example.com"]);
    expect(mocks.claim.mock.calls[0]![0]).toMatchObject({
      where:{id:first.id,tenantId:scope.tenantId,createdByUserId:scope.actorUserId,
        thread:{tenantId:scope.tenantId,targetType:scope.targetType,targetId:scope.targetId},
        status:"DRAFT",provider:"resend",providerMessageId:null,fromAddress:formattedFrom,
        toAddresses:{equals:[first.email]},attachmentLinks:{none:{}},replyToAddress:rows[0].replyToAddress},
      data:{status:"QUEUED"},
    });
    expect(mocks.transport).toHaveBeenCalledExactlyOnceWith({
      idempotencyKey:first.id,from:formattedFrom,to:first.email,replyTo:rows[0].replyToAddress,
      subject:plan.subject,text:plan.bodyText,
      tags: [{name:"sce_record_attempt",value:first.id}],
    });
    expect(mocks.confirm.mock.calls[0]![0]).toMatchObject({
      where:{id:first.id,status:"QUEUED",tenantId:scope.tenantId,providerMessageId:null,replyToAddress:rows[0].replyToAddress},
      data:{status:"SENT",providerMessageId:"provider-id-123",sentAt:expect.any(Date)},
    });
    expect(mocks.claim.mock.invocationCallOrder[0]).toBeLessThan(mocks.transport.mock.invocationCallOrder[0]);
    expect(rows[1].status).toBe("DRAFT");
    expect(mocks.audit).toHaveBeenCalledExactlyOnceWith(tx,expect.objectContaining({tenantId:scope.tenantId,moduleKey:"sponsoring",entityId:scope.targetId,action:"EMAIL_SENT"}));
    expect(JSON.stringify(mocks.audit.mock.calls)).not.toMatch(/reply\+|a@example.com|Question|provider-id-123/);
    expect(JSON.stringify(result)).not.toContain("reply+");
    expect(JSON.stringify(result)).not.toContain("provider-id");
  });

  it("rolls confirmation back when durable audit fails; never resends",async()=>{
    mocks.audit.mockRejectedValueOnce(new Error("audit unavailable"));
    expect(await dispatchReservedSponsorRecordAttempt(input,mocks.transport)).toEqual({kind:"STATUS_ONLY",status:"QUEUED"});
    expect(rows[0].status).toBe("QUEUED");
    expect(rows[0].providerMessageId).toBeNull();
    expect(await dispatchReservedSponsorRecordAttempt(input,mocks.transport)).toEqual({kind:"STATUS_ONLY",status:"QUEUED"});
    expect(mocks.transport).toHaveBeenCalledTimes(1);
  });
  it("blocks an inconsistent pre-existing receipt before claiming",async()=>{
    rows[0].providerEventId="previous-provider-event";
    await expect(dispatchReservedSponsorRecordAttempt(input,mocks.transport)).rejects.toMatchObject({code:"INVALID_INPUT"});
    expect(mocks.claim).not.toHaveBeenCalled();
    expect(mocks.transport).not.toHaveBeenCalled();
  });
  it("does not dispatch an already accepted or unresolved queued reservation", async () => {
    rows[0].status = "QUEUED";
    expect(await dispatchReservedSponsorRecordAttempt(input,mocks.transport)).toEqual({kind:"STATUS_ONLY",status:"QUEUED"});
    rows[0].status = "SENT";
    await expect(dispatchReservedSponsorRecordAttempt(input,mocks.transport)).rejects.toMatchObject({code:"INVALID_INPUT"});
    rows[0].sentAt = new Date();
    rows[0].providerMessageId = "provider-id-123";
    expect(await dispatchReservedSponsorRecordAttempt(input,mocks.transport)).toEqual({kind:"STATUS_ONLY",status:"SENT"});
    expect(mocks.claim).not.toHaveBeenCalled();
    expect(mocks.transport).not.toHaveBeenCalled();
  });

  it("never discloses queued or sent status after fresh authorization denies access", async () => {
    rows[0].status="QUEUED";
    mocks.guard.mockResolvedValueOnce(false);
    await expect(dispatchReservedSponsorRecordAttempt(input,mocks.transport)).rejects.toMatchObject({code:"TARGET_NOT_FOUND"});
    rows[0].status="SENT";
    mocks.guard.mockResolvedValueOnce(false);
    await expect(dispatchReservedSponsorRecordAttempt(input,mocks.transport)).rejects.toMatchObject({code:"TARGET_NOT_FOUND"});
    expect(mocks.transport).not.toHaveBeenCalled();
  });
  it.each(["DRAFT","QUEUED","FAILED","SENT","DELIVERED"])("does not skip past a %s sibling without confirmation",async status=>{
    rows[0]!.status=status;
    const f=withDocuments();
    await expect(f.send(second.id)).rejects.toMatchObject({code:"INVALID_INPUT"});
    expect(f.storage.download).not.toHaveBeenCalled();
    expect(mocks.claim).not.toHaveBeenCalled();
    expect(f.sendWithDocuments).not.toHaveBeenCalled();
  });

  it.each(["wrapped","uppercase","different-parent","draft-receipt"])("rejects %s sibling drift before claim",async kind=>{
    const sibling=rows[1]!;
    if(kind==="wrapped") sibling.replyToAddress="Club <"+sibling.replyToAddress+">";
    if(kind==="uppercase") sibling.replyToAddress=sibling.replyToAddress.toUpperCase();
    if(kind==="different-parent") Object.assign(sibling,{inReplyTo:"<other@example.test>"});
    if(kind==="draft-receipt") sibling.providerMessageId="provider-id-123";
    await expect(dispatchReservedSponsorRecordAttempt(input,mocks.transport)).rejects.toMatchObject({code:"INVALID_INPUT"});
    expect(mocks.claim).not.toHaveBeenCalled();
    expect(mocks.transport).not.toHaveBeenCalled();
  });

  it("only one of two simultaneous claimants invokes transport", async () => {
    const result = await Promise.all([
      dispatchReservedSponsorRecordAttempt(input,mocks.transport),
      dispatchReservedSponsorRecordAttempt(input,mocks.transport),
    ]);
    expect(result.filter(item=>item.kind==="ACCEPTED")).toHaveLength(1);
    expect(mocks.transport).toHaveBeenCalledTimes(1);
    expect(mocks.confirm).toHaveBeenCalledTimes(1);
  });

  it("treats an ambiguous provider failure as status-only and never resends", async () => {
    mocks.transport.mockRejectedValueOnce(new Error("lost response"));
    expect(await dispatchReservedSponsorRecordAttempt(input,mocks.transport)).toEqual({kind:"STATUS_ONLY",status:"QUEUED"});
    expect(await dispatchReservedSponsorRecordAttempt(input,mocks.transport)).toEqual({kind:"STATUS_ONLY",status:"QUEUED"});
    expect(mocks.transport).toHaveBeenCalledTimes(1);
    expect(mocks.confirm).not.toHaveBeenCalled();
  });
  it("keeps the attempt queued when provider acceptance cannot be persisted", async () => {
    mocks.confirm.mockRejectedValueOnce({code:"P2002"});
    expect(await dispatchReservedSponsorRecordAttempt(input,mocks.transport)).toEqual({kind:"STATUS_ONLY",status:"QUEUED"});
    expect(await dispatchReservedSponsorRecordAttempt(input,mocks.transport)).toEqual({kind:"STATUS_ONLY",status:"QUEUED"});
    expect(mocks.transport).toHaveBeenCalledTimes(1);
  });
  it("does not call transport after lost CAS or transaction serialization conflict", async () => {
    mocks.claim.mockResolvedValueOnce({count:0});
    expect(await dispatchReservedSponsorRecordAttempt(input,mocks.transport)).toEqual({kind:"STATUS_ONLY",status:"UNKNOWN"});
    mocks.transaction.mockRejectedValueOnce({code:"P2034"});
    expect(await dispatchReservedSponsorRecordAttempt(input,mocks.transport)).toEqual({kind:"STATUS_ONLY",status:"UNKNOWN"});
    expect(mocks.transport).not.toHaveBeenCalled();
  });
  it("rejects a changed or missing whole batch, incorrect actor or unrelated attempt", async () => {
    rows[1].bodyText = "changed";
    await expect(dispatchReservedSponsorRecordAttempt(input,mocks.transport)).rejects.toMatchObject({code:"INVALID_INPUT"});
    rows[1].bodyText = plan.bodyText;
    rows[1].createdByUserId = "unrelated";
    await expect(dispatchReservedSponsorRecordAttempt(input,mocks.transport)).rejects.toMatchObject({code:"INVALID_INPUT"});
    await expect(dispatchReservedSponsorRecordAttempt({...input,attemptId:"unrelated"},mocks.transport)).rejects.toMatchObject({code:"INVALID_INPUT"});
    rows[1].createdByUserId = scope.actorUserId;
    rows.pop();
    await expect(dispatchReservedSponsorRecordAttempt(input,mocks.transport)).rejects.toMatchObject({code:"INVALID_INPUT"});
    expect(mocks.claim).not.toHaveBeenCalled();
    expect(mocks.transport).not.toHaveBeenCalled();
  });
  it("refuses duplicated/malformed recipient capabilities and changed sender", async () => {
    rows[1].replyToAddress = rows[0].replyToAddress;
    await expect(dispatchReservedSponsorRecordAttempt(input,mocks.transport)).rejects.toMatchObject({code:"INVALID_INPUT"});
    rows[1].replyToAddress = "reply+sce2-" + "2".repeat(48) + "@wrong.example.com";
    await expect(dispatchReservedSponsorRecordAttempt(input,mocks.transport)).rejects.toMatchObject({code:"INVALID_INPUT"});
    mocks.sender.mockResolvedValueOnce({providerStatus:"VERIFIED",source:"TENANT",senderIdentityId:"identity-a",displayName:"Club",emailAddress:"changed@example.com",formattedFrom:"Club <changed@example.com>"});
    mocks.defaults.mockResolvedValueOnce([{id:"identity-a",tenantId:"club-a",scopeKind:"TENANT_WIDE",displayName:"Club",emailAddress:"changed@example.com"}]);
    await expect(dispatchReservedSponsorRecordAttempt(input,mocks.transport)).rejects.toMatchObject({code:"INVALID_INPUT"});
    expect(mocks.claim).not.toHaveBeenCalled();
    expect(mocks.transport).not.toHaveBeenCalled();
  });
  it("refuses inactive target/membership, rejected review, unauthorized sender or attachments", async () => {
    mocks.guard.mockResolvedValueOnce(false);
    await expect(dispatchReservedSponsorRecordAttempt(input,mocks.transport)).rejects.toMatchObject({code:"TARGET_NOT_FOUND"});
    mocks.guard.mockResolvedValueOnce(false);
    await expect(dispatchReservedSponsorRecordAttempt(input,mocks.transport)).rejects.toMatchObject({code:"TARGET_NOT_FOUND"});
    mocks.review.mockResolvedValueOnce({kind:"REJECTED",reason:"UNKNOWN_ADDRESS"});
    expect(await dispatchReservedSponsorRecordAttempt(input,mocks.transport)).toEqual({kind:"REJECTED",reason:"UNKNOWN_ADDRESS"});
    mocks.sender.mockResolvedValueOnce({providerStatus:"UNKNOWN"});
    await expect(dispatchReservedSponsorRecordAttempt(input,mocks.transport)).rejects.toMatchObject({code:"SEND_FORBIDDEN"});
    mocks.review.mockResolvedValueOnce({...reviewed,attachmentIds:["file"]});
    await expect(dispatchReservedSponsorRecordAttempt({...input,attachmentIds:["file"]},mocks.transport)).rejects.toMatchObject({code:"INVALID_INPUT"});
    expect(mocks.claim).not.toHaveBeenCalled();
    expect(mocks.transport).not.toHaveBeenCalled();
  });

  it("does not claim after tenant default changes after review", async () => {
    mocks.defaults.mockResolvedValueOnce([]);
    await expect(dispatchReservedSponsorRecordAttempt(input,mocks.transport)).rejects.toMatchObject({code:"TARGET_NOT_FOUND"});
    expect(mocks.claim).not.toHaveBeenCalled();
    expect(mocks.transport).not.toHaveBeenCalled();
  });
  it("malformed acceptance does not establish sending or enable reply association", async () => {
    mocks.transport.mockResolvedValueOnce({provider:"resend",providerMessageId:"invalid id\n"});
    expect(await dispatchReservedSponsorRecordAttempt(input,mocks.transport)).toEqual({kind:"STATUS_ONLY",status:"QUEUED"});
    expect(rows[0].providerMessageId).toBeNull();
    expect(mocks.confirm).not.toHaveBeenCalled();
    expect(second.id).not.toBe(first.id);
  });

  function withDocuments(){
    const file={id:"file-a",tenantId:scope.tenantId,createdByUserId:scope.actorUserId,sourceType:"UPLOAD",
      storageKey:"communication/club-a/file-a/file.txt",sanitizedFilename:"file.txt",contentType:"text/plain",
      sizeBytes:3,checksumSha256:createHash("sha256").update("abc").digest("hex"),lifecycleStatus:"READY",scanStatus:"CLEAN",
      _count:{communicationCenterMessageLinks:0,platformCommunicationLinks:0,personalSignatureAssetLinks:0,clubMeldungLinks:0},
      messageLinks:rows.map(row=>({tenantId:scope.tenantId,messageId:row.id,sortOrder:0,
        message:{tenantId:scope.tenantId,createdByUserId:scope.actorUserId,direction:"OUTBOUND",channel:"EMAIL",provider:"resend",
          toAddresses:row.toAddresses,thread:{tenantId:scope.tenantId,targetType:scope.targetType,targetId:scope.targetId}}})),
    };
    const bind=()=>rows.forEach(row=>{
      row.attachmentLinks=[{attachmentId:file.id,sortOrder:0}];
      row.attachments=documentStamp({...scope,attemptId:row.id,recipient:row.toAddresses[0]!,replyTo:row.replyToAddress},[file]);
    });
    bind();
    mocks.files.mockImplementation(async()=>structuredClone([file]));
    mocks.review.mockResolvedValue({...reviewed,attachmentIds:[file.id]});
    const storage={upload:vi.fn(),delete:vi.fn(),download:vi.fn().mockImplementation(async()=>({
      stream:new Response("abc").body!,sizeBytes:3,contentType:"text/plain",
    }))};
    const sendWithDocuments=vi.fn().mockResolvedValue({provider:"resend",providerMessageId:"provider-document-001"});
    const send=(attemptId=first.id)=>dispatchReservedSponsorRecordAttempt({...input,attemptId,attachmentIds:[file.id]},
      mocks.transport,{storage,sendWithDocuments});
    return {send,sendWithDocuments,storage,file,bind};
  }

  it("rechecks every recipient and file after I/O and claims before the only document transport",async()=>{
    const f=withDocuments();
    expect(await f.send()).toEqual({kind:"ACCEPTED",status:"SENT"});
    expect(mocks.files).toHaveBeenCalledTimes(2);
    expect(mocks.guard).toHaveBeenCalledTimes(2);
    expect(mocks.guard.mock.invocationCallOrder[0]).toBeLessThan(f.storage.download.mock.invocationCallOrder[0]);
    expect(f.storage.download.mock.invocationCallOrder[0]).toBeLessThan(mocks.guard.mock.invocationCallOrder[1]);
    expect(mocks.claim.mock.invocationCallOrder[0]).toBeLessThan(f.sendWithDocuments.mock.invocationCallOrder[0]);
    expect(f.sendWithDocuments).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      to:first.email,replyTo:rows[0].replyToAddress,idempotencyKey:first.id,
      attachments:[{filename:"file.txt",content:Buffer.from("abc"),contentType:"text/plain"}],
    }));
    expect(mocks.transport).not.toHaveBeenCalled();
    expect(mocks.claim.mock.calls[0][0].where).toMatchObject({attachments:{equals:rows[0].attachments},
      AND:[{attachmentLinks:{some:{attachment:{is:{scanStatus:"CLEAN",checksumSha256:f.file.checksumSha256}}}}}]});
    expect(mocks.confirm.mock.calls[0][0].where.attachments).toEqual({equals:rows[0].attachments});
    expect(rows[1].status).toBe("DRAFT");
    expect(await f.send()).toEqual({kind:"STATUS_ONLY",status:"SENT"});
    expect(f.storage.download).toHaveBeenCalledOnce();
    f.sendWithDocuments.mockResolvedValueOnce({provider:"resend",providerMessageId:"provider-document-002"});
    expect(await f.send(second.id)).toEqual({kind:"ACCEPTED",status:"SENT"});
    expect(f.sendWithDocuments.mock.calls[1][0].replyTo).toBe(rows[1].replyToAddress);
    expect(f.sendWithDocuments.mock.calls[1][0].to).toBe(second.email);
    expect(JSON.stringify(mocks.audit.mock.calls)).not.toMatch(/file.txt|checksumSha256|recordDocumentSetV1|reply\+/);
  });
  it.each(["role","sender","foreign","partial","changed-file","rebound","quarantine","pending","lost-link","missing-stamp","wrong-recipient","storage","corrupt","wrong-thread"])(
    "prevents %s drift before claiming and never downgrades to text",async kind=>{
      const f=withDocuments();
      if(kind==="role")mocks.guard.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
      if(kind==="sender")mocks.defaults.mockResolvedValueOnce([{id:"identity-a",tenantId:"club-a",scopeKind:"TENANT_WIDE",displayName:"Club",emailAddress:"club@example.com"}]).mockResolvedValueOnce([]);
      if(kind==="foreign")f.file.tenantId="club-b";
      if(kind==="partial")f.file.messageLinks.pop();
      if(kind==="pending")f.file.scanStatus="PENDING";
      if(kind==="lost-link")rows[1].attachmentLinks=[];
      if(kind==="missing-stamp")rows[0].attachments=null;
      if(kind==="wrong-recipient")rows[1].attachments=rows[0].attachments;
      if(kind==="wrong-thread")rows[1].threadId="other";
      if(kind==="storage")f.storage.download.mockRejectedValueOnce(new Error("unavailable"));
      if(["changed-file","rebound","quarantine","corrupt"].includes(kind)){
        f.storage.download.mockImplementationOnce(async()=>{
          if(kind==="quarantine")f.file.scanStatus="QUARANTINED";
          if(kind==="changed-file"||kind==="rebound")f.file.checksumSha256="b".repeat(64);
          if(kind==="rebound")f.bind();
          return {stream:new Response(kind==="corrupt"?"xyz":"abc").body!,sizeBytes:3,contentType:"text/plain"};
        });
      }
      await expect(f.send()).rejects.toThrow();
      expect(mocks.claim).not.toHaveBeenCalled();
      expect(f.sendWithDocuments).not.toHaveBeenCalled();
      expect(mocks.transport).not.toHaveBeenCalled();
      if(["role","sender","changed-file","rebound","quarantine"].includes(kind))expect(f.storage.download).toHaveBeenCalledOnce();
      if(["pending","partial","foreign","missing-stamp","lost-link","wrong-recipient","wrong-thread"].includes(kind))expect(f.storage.download).not.toHaveBeenCalled();
    });
  it("never retries delivery after an ambiguous provider response",async()=>{
    const f=withDocuments();
    f.sendWithDocuments.mockRejectedValueOnce(new Error("timeout"));
    expect(await f.send()).toEqual({kind:"STATUS_ONLY",status:"QUEUED"});
    expect(await f.send()).toEqual({kind:"STATUS_ONLY",status:"QUEUED"});
    expect(f.sendWithDocuments).toHaveBeenCalledOnce();
    expect(f.storage.download).toHaveBeenCalledOnce();
    expect(mocks.audit).not.toHaveBeenCalled();
  });
  it("never claims or sends an attached draft as text after removal of all its links",async()=>{
    withDocuments();
    mocks.review.mockResolvedValue(reviewed);
    rows.forEach(row=>{row.attachmentLinks=[]});
    await expect(dispatchReservedSponsorRecordAttempt(input,mocks.transport)).rejects.toThrow();
    expect(mocks.claim).not.toHaveBeenCalled();
    expect(mocks.transport).not.toHaveBeenCalled();
  });
  it.each([false, true])("bounds provider waits and never treats late acceptance as permission to resend (files=%s)",async attached=>{
    vi.useFakeTimers();
    try {
      const files=attached ? withDocuments() : null;
      const provider=files?.sendWithDocuments ?? mocks.transport;
      let deliver!: (result:{provider:string;providerMessageId:string})=>void;
      provider.mockReturnValueOnce(new Promise(resolve=>{deliver=resolve;}));
      const submit=()=>files ? files.send() : dispatchReservedSponsorRecordAttempt(input,mocks.transport);
      const pending=submit();
      await vi.advanceTimersByTimeAsync(29_999);
      expect(provider).toHaveBeenCalledOnce();
      expect(rows[0].status).toBe("QUEUED");
      expect(mocks.confirm).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);
      expect(await pending).toEqual({kind:"STATUS_ONLY",status:"QUEUED"});
      deliver({provider:"resend",providerMessageId:"arrived-late"});
      await vi.advanceTimersByTimeAsync(0);
      expect(await submit()).toEqual({kind:"STATUS_ONLY",status:"QUEUED"});
      expect(provider).toHaveBeenCalledOnce();
      expect(mocks.confirm).not.toHaveBeenCalled();
      expect(mocks.audit).not.toHaveBeenCalled();
      expect(rows[1].status).toBe("DRAFT");
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it("losing storage before the claim leaves the draft untouched", async()=>{
    vi.useFakeTimers();
    try {
      const f=withDocuments();
      f.storage.download.mockImplementationOnce(()=>new Promise(()=>{}));
      const pending=expect(f.send()).rejects.toThrow("timed out");
      await vi.advanceTimersByTimeAsync(15_000);
      await pending;
      expect(rows[0].status).toBe("DRAFT");
      expect(mocks.claim).not.toHaveBeenCalled();
      expect(mocks.transport).not.toHaveBeenCalled();
      expect(f.sendWithDocuments).not.toHaveBeenCalled();
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it("keeps the first recipient and text fixed even if the plan changes during claim",async()=>{
    const supplied=structuredClone({plan,scope});
    mocks.claim.mockImplementationOnce(async()=>{
      supplied.plan.bodyText="another message";
      supplied.plan.attempts[0]!.email="another@example.com";
      supplied.scope.tenantId="other";
      rows[0].status="QUEUED";
      return {count:1};
    });
    expect(await dispatchReviewedRecordDeliveryAttempt({...supplied,attemptId:first.id,
      validateTarget:mocks.guard,transport:mocks.transport})).toEqual({kind:"ACCEPTED",status:"SENT"});
    expect(mocks.transport).toHaveBeenCalledWith(expect.objectContaining({to:first.email,text:plan.bodyText}));
    expect(mocks.audit).toHaveBeenCalledWith(tx,expect.objectContaining({tenantId:scope.tenantId}));
  });

  it("does not switch recipients if the sponsor input changes during review",async()=>{
    const supplied=structuredClone(input);
    const pending=dispatchReservedSponsorRecordAttempt(supplied,mocks.transport);
    supplied.attemptId=second.id;
    supplied.tenantKey="other";
    expect(await pending).toEqual({kind:"ACCEPTED",status:"SENT"});
    expect(mocks.transport).toHaveBeenCalledWith(expect.objectContaining({to:first.email}));
    expect(mocks.guard).toHaveBeenCalledWith(tx,expect.objectContaining({tenantKey:"a"}),expect.any(Array));
  });

  it("racing claimants only submit one document envelope",async()=>{
    const f=withDocuments();
    const result=await Promise.all([f.send(),f.send()]);
    expect(result.filter(r=>r.kind==="ACCEPTED")).toHaveLength(1);
    expect(f.sendWithDocuments).toHaveBeenCalledOnce();
  });
});
