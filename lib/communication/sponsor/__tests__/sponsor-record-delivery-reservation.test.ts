import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { reserveSponsorRecordDelivery } from "@/lib/communication/sponsor/sponsor-record-delivery-reservation";

const mocks=vi.hoisted(()=>({review:vi.fn(),sender:vi.fn(),existing:vi.fn(),guard:vi.fn(),defaults:vi.fn(),upsert:vi.fn(),createMany:vi.fn(),transaction:vi.fn()}));
vi.mock("@/lib/communication/sponsor/sponsor-record-message-review",()=>({reviewSponsorRecordMessage:mocks.review}));
vi.mock("@/lib/communication/email-sender-service",()=>({resolveTenantEmailSender:mocks.sender}));
vi.mock("@/lib/communication/sponsor/sponsor-record-delivery-guard",()=>({canClaimSponsorRecordDelivery:mocks.guard}));
vi.mock("@/lib/db/prisma",()=>({prisma:{ $transaction:mocks.transaction, communicationMessage:{findMany:mocks.existing} }}));
const request={tenantId:"club-a",tenantKey:"a",actorUserId:"actor-a",sponsorOrganisationId:"sponsor-a",idempotencyKey:"valid-request-id-123",
  selectedEmails:["b@example.com","a@example.com"],subject:"Hello",bodyText:"Question",attachmentIds:[]};
const reviewed={kind:"REVIEWED",tenantId:"club-a",targetType:"SPONSOR_ORGANISATION",targetId:"sponsor-a",actorUserId:"actor-a",
  subject:"Hello",bodyText:"Question",recipients:[{email:"b@example.com"},{email:"a@example.com"}],attachmentIds:[]};
const tx={tenantCommunicationSenderIdentity:{findMany:mocks.defaults},communicationMessage:{findMany:mocks.existing,createMany:mocks.createMany},communicationThread:{upsert:mocks.upsert}};
describe("canonical sponsor text message reservation",()=>{
  beforeEach(()=>{
    vi.resetAllMocks();vi.stubEnv("EMAIL_INBOUND_DOMAIN","reply.example.com");
    mocks.review.mockResolvedValue(reviewed);
    mocks.sender.mockResolvedValue({providerStatus:"VERIFIED",source:"TENANT",senderIdentityId:"identity-a",displayName:"Club",emailAddress:"club@example.com",formattedFrom:"Club <club@example.com>"});
    mocks.existing.mockResolvedValue([]);mocks.guard.mockResolvedValue(true);
    mocks.defaults.mockResolvedValue([{id:"identity-a",tenantId:"club-a",scopeKind:"TENANT_WIDE",displayName:"Club",emailAddress:"club@example.com"}]);
    mocks.upsert.mockResolvedValue({id:"thread-a"});mocks.createMany.mockResolvedValue({count:2});
    mocks.transaction.mockImplementation(async fn=>fn(tx));
  });
  afterEach(()=>vi.unstubAllEnvs());
  it("reserves all recipients atomically on canonical thread with independent secrets, but no mail and no status claim",async()=>{
    const result=await reserveSponsorRecordDelivery(request);
    expect(result).toMatchObject({kind:"RESERVED",attempts:[{recipient:"a@example.com",status:"DRAFT"},{recipient:"b@example.com",status:"DRAFT"}]});
    expect(mocks.review).toHaveBeenCalledWith(request);
    expect(mocks.transaction.mock.calls[0]![1]).toEqual({isolationLevel:"Serializable"});
    expect(mocks.guard).toHaveBeenCalledExactlyOnceWith(tx,{tenantId:"club-a",tenantKey:"a",targetType:"SPONSOR_ORGANISATION",targetId:"sponsor-a",actorUserId:"actor-a"},["a@example.com","b@example.com"]);
    expect(mocks.upsert.mock.calls[0]![0].where).toEqual({tenantId_targetType_targetId:{tenantId:"club-a",targetType:"SPONSOR_ORGANISATION",targetId:"sponsor-a"}});
    const rows=mocks.createMany.mock.calls[0]![0].data;
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({tenantId:"club-a",threadId:"thread-a",createdByUserId:"actor-a",status:"DRAFT",toAddresses:["a@example.com"],provider:"resend"});
    expect(rows[1].toAddresses).toEqual(["b@example.com"]);
    expect(rows[0].replyToAddress).not.toBe(rows[1].replyToAddress);
    expect(JSON.stringify(result)).not.toContain("reply+");
  });
  it("never reserves if review rejects or attachment fanout is unavailable",async()=>{
    mocks.review.mockResolvedValueOnce({kind:"REJECTED",reason:"UNKNOWN_ADDRESS"});
    expect(await reserveSponsorRecordDelivery(request)).toEqual({kind:"REJECTED",reason:"UNKNOWN_ADDRESS"});
    mocks.review.mockResolvedValueOnce({...reviewed,attachmentIds:["file-a"]});
    await expect(reserveSponsorRecordDelivery({...request,attachmentIds:["file-a"]})).rejects.toMatchObject({code:"INVALID_INPUT"});
    expect(mocks.transaction).not.toHaveBeenCalled();
  });
  it("fails before writes if sender or inbound domain is unavailable",async()=>{
    mocks.sender.mockResolvedValueOnce({providerStatus:"UNKNOWN",formattedFrom:"Club <club@example.com>"});
    await expect(reserveSponsorRecordDelivery(request)).rejects.toMatchObject({code:"SEND_FORBIDDEN"});
    vi.stubEnv("EMAIL_INBOUND_DOMAIN","");
    await expect(reserveSponsorRecordDelivery(request)).rejects.toMatchObject({code:"SEND_FORBIDDEN"});
    expect(mocks.transaction).not.toHaveBeenCalled();
  });
  it("returns exactly the existing immutable attempts, including unresolved QUEUED state",async()=>{
    await reserveSponsorRecordDelivery(request);
    const rows=mocks.createMany.mock.calls[0]![0].data.map((row:any)=>({...row,status:"QUEUED",attachmentLinks:[]}));
    mocks.existing.mockResolvedValue(rows);
    const again=await reserveSponsorRecordDelivery(request);
    expect(again).toMatchObject({kind:"RESERVED",attempts:[{status:"QUEUED"},{status:"QUEUED"}]});
    expect(mocks.createMany).toHaveBeenCalledTimes(1);
    mocks.review.mockResolvedValueOnce({...reviewed,bodyText:"Changed"});
    await expect(reserveSponsorRecordDelivery({...request,bodyText:"Changed"})).rejects.toMatchObject({code:"INVALID_INPUT"});
    expect(mocks.createMany).toHaveBeenCalledTimes(1);
  });
  it("does not write another attempt after a serialization or uniqueness conflict",async()=>{
    await reserveSponsorRecordDelivery(request);
    const rows=mocks.createMany.mock.calls[0]![0].data.map((row:any)=>({...row,attachmentLinks:[]}));
    mocks.transaction.mockRejectedValueOnce({code:"P2034"});mocks.existing.mockResolvedValueOnce(rows);
    expect(await reserveSponsorRecordDelivery(request)).toMatchObject({kind:"RESERVED"});
    expect(mocks.createMany).toHaveBeenCalledTimes(1);
    mocks.transaction.mockRejectedValueOnce({code:"P2002"});
    await expect(reserveSponsorRecordDelivery(request)).rejects.toMatchObject({code:"INVALID_INPUT"});
    expect(mocks.createMany).toHaveBeenCalledTimes(1);
  });
  it("does not disclose an existing reservation after revocation, even on conflict recovery",async()=>{
    await reserveSponsorRecordDelivery(request);
    const rows=mocks.createMany.mock.calls[0]![0].data.map((row:any)=>({...row,attachmentLinks:[]}));
    mocks.existing.mockResolvedValue(rows);
    mocks.guard.mockResolvedValueOnce(false);
    await expect(reserveSponsorRecordDelivery(request)).rejects.toMatchObject({code:"SEND_FORBIDDEN"});
    mocks.transaction.mockRejectedValueOnce({code:"P2034"});
    mocks.guard.mockResolvedValueOnce(false);
    await expect(reserveSponsorRecordDelivery(request)).rejects.toMatchObject({code:"SEND_FORBIDDEN"});
    expect(mocks.createMany).toHaveBeenCalledTimes(1);
  });
  it("refuses reservation when the tenant default sender changed after review", async () => {
    mocks.defaults.mockResolvedValueOnce([]);
    await expect(reserveSponsorRecordDelivery(request)).rejects.toMatchObject({code:"SEND_FORBIDDEN"});
    expect(mocks.upsert).not.toHaveBeenCalled();
  });
  it("refuses target deactivation at reservation and incomplete batch count",async()=>{
    mocks.guard.mockResolvedValueOnce(false);
    await expect(reserveSponsorRecordDelivery(request)).rejects.toMatchObject({code:"SEND_FORBIDDEN"});
    expect(mocks.createMany).not.toHaveBeenCalled();
    mocks.createMany.mockResolvedValueOnce({count:1});
    await expect(reserveSponsorRecordDelivery(request)).rejects.toMatchObject({code:"INVALID_INPUT"});
  });
});

