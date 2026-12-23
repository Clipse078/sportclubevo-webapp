import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dispatchReviewedRecordDeliveryAttempt } from "@/lib/communication/record-delivery-dispatch";
import { planRecordDelivery } from "@/lib/communication/record-delivery-plan";
import { dispatchReservedSponsorRecordAttempt } from "@/lib/communication/sponsor/sponsor-record-delivery-dispatch";

const mocks = vi.hoisted(() => ({
  review: vi.fn(), sender: vi.fn(), read: vi.fn(), guard: vi.fn(), defaults: vi.fn(),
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
  tenantCommunicationSenderIdentity:{findMany:mocks.defaults},
  communicationMessage: { findMany: mocks.read, updateMany: (query:any)=>query.where.status==="DRAFT"?mocks.claim(query):mocks.confirm(query) },
};
type Row = {
  id: string; threadId:string; direction: string; channel: string; status: string; createdByUserId: string;
  subject: string; bodyText: string; fromAddress: string; toAddresses: string[]; provider: string;
  attachmentLinks: unknown[]; replyToAddress: string; providerMessageId: string | null; providerEventId:string|null; messageIdHeader:string|null; sentAt: Date | null;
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
});

