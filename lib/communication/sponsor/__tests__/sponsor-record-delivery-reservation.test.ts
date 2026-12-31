import { recordUploadScope } from "@/lib/communication/record-upload-scope";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";
import { reserveSponsorRecordDelivery } from "@/lib/communication/sponsor/sponsor-record-delivery-reservation";

type ReservedFixtureRow = {id:string; toAddresses:string[]; replyToAddress:string; attachments?:{recordDocumentSetV1:string}; status:string};

const mocks=vi.hoisted(()=>({review:vi.fn(),sender:vi.fn(),existing:vi.fn(),guard:vi.fn(),defaults:vi.fn(),upsert:vi.fn(),createMany:vi.fn(),attachmentRows:vi.fn(),linkMany:vi.fn(),transaction:vi.fn()}));
vi.mock("@/lib/communication/sponsor/sponsor-record-message-review",()=>({reviewSponsorRecordMessage:mocks.review}));
vi.mock("@/lib/communication/email-sender-service",()=>({resolveTenantEmailSender:mocks.sender}));
vi.mock("@/lib/communication/sponsor/sponsor-record-delivery-guard",()=>({canClaimSponsorRecordDelivery:mocks.guard}));
vi.mock("@/lib/db/prisma",()=>({prisma:{ $transaction:mocks.transaction, communicationMessage:{findMany:mocks.existing} }}));
const request={tenantId:"club-a",tenantKey:"a",actorUserId:"actor-a",sponsorOrganisationId:"sponsor-a",idempotencyKey:"valid-request-id-123",
  selectedEmails:["b@example.com","a@example.com"],subject:"Hello",bodyText:"Question",attachmentIds:[]};
const reviewed={kind:"REVIEWED",tenantId:"club-a",targetType:"SPONSOR_ORGANISATION",targetId:"sponsor-a",actorUserId:"actor-a",
  subject:"Hello",bodyText:"Question",recipients:[{email:"b@example.com"},{email:"a@example.com"}],attachmentIds:[]};
const tx={tenantCommunicationSenderIdentity:{findMany:mocks.defaults},communicationMessage:{findMany:mocks.existing,createMany:mocks.createMany},communicationThread:{upsert:mocks.upsert},communicationAttachment:{findMany:mocks.attachmentRows},communicationMessageAttachment:{createMany:mocks.linkMany}};
describe("canonical sponsor text message reservation",()=>{
  beforeEach(()=>{
    vi.resetAllMocks();vi.stubEnv("EMAIL_INBOUND_DOMAIN","reply.example.com");
    mocks.review.mockResolvedValue(reviewed);
    mocks.sender.mockResolvedValue({providerStatus:"VERIFIED",source:"TENANT",senderIdentityId:"identity-a",displayName:"Club",emailAddress:"club@example.com",formattedFrom:"Club <club@example.com>"});
    mocks.existing.mockResolvedValue([]);mocks.guard.mockResolvedValue(true);
    mocks.defaults.mockResolvedValue([{id:"identity-a",tenantId:"club-a",scopeKind:"TENANT_WIDE",displayName:"Club",emailAddress:"club@example.com"}]);
    mocks.upsert.mockResolvedValue({id:"thread-a"});mocks.createMany.mockResolvedValue({count:2});
    mocks.attachmentRows.mockResolvedValue([]);mocks.linkMany.mockResolvedValue({count:2});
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
    const rows: ReservedFixtureRow[]=mocks.createMany.mock.calls[0]![0].data;
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({tenantId:"club-a",threadId:"thread-a",createdByUserId:"actor-a",status:"DRAFT",toAddresses:["a@example.com"],provider:"resend"});
    expect(rows[1].toAddresses).toEqual(["b@example.com"]);
    expect(rows[0].replyToAddress).not.toBe(rows[1].replyToAddress);
    expect(JSON.stringify(result)).not.toContain("reply+");
  });
  it("never reserves if review rejects or scoped attachment fanout is unavailable",async()=>{
    mocks.review.mockResolvedValueOnce({kind:"REJECTED",reason:"UNKNOWN_ADDRESS"});
    expect(await reserveSponsorRecordDelivery(request)).toEqual({kind:"REJECTED",reason:"UNKNOWN_ADDRESS"});
    mocks.review.mockResolvedValueOnce({...reviewed,attachmentIds:["file-a"]});
    await expect(reserveSponsorRecordDelivery({...request,attachmentIds:["file-a"]})).rejects.toMatchObject({code:"INVALID_INPUT"});
    expect(mocks.attachmentRows).toHaveBeenCalledOnce();
    expect(mocks.upsert).not.toHaveBeenCalled();
    expect(mocks.createMany).not.toHaveBeenCalled();
    expect(mocks.linkMany).not.toHaveBeenCalled();
  });
  const file = () => ({
    id:"file-a",tenantId:"club-a",createdByUserId:"actor-a",sourceType:"UPLOAD",
    storageKey:"communication/club-a/file-a/file.pdf",sanitizedFilename:"file.pdf",contentType:"application/pdf",
    ingestionMetadata:recordUploadScope(reviewed,request.selectedEmails,{
      id:"file-a",sanitizedFilename:"file.pdf",contentType:"application/pdf",sizeBytes:4,
      checksumSha256:createHash("sha256").update("file").digest("hex"),
    }),
    sizeBytes:4,checksumSha256:createHash("sha256").update("file").digest("hex"),lifecycleStatus:"READY",scanStatus:"CLEAN",
    _count:{communicationCenterMessageLinks:0,platformCommunicationLinks:0,personalSignatureAssetLinks:0,clubMeldungLinks:0},
    messageLinks:[],
  });
  it("does not pin an unscanned upload to any recipient",async()=>{
    mocks.review.mockResolvedValue({...reviewed,attachmentIds:["file-a"]});
    mocks.attachmentRows.mockResolvedValue([{...file(),scanStatus:"PENDING"}]);
    await expect(reserveSponsorRecordDelivery({...request,attachmentIds:["file-a"]})).rejects.toMatchObject({code:"INVALID_INPUT"});
    expect(mocks.upsert).not.toHaveBeenCalled();
    expect(mocks.createMany).not.toHaveBeenCalled();
    expect(mocks.linkMany).not.toHaveBeenCalled();
  });
  it("creates the entire document fan-out in the same serializable reservation, and replays without new writes", async()=>{
    const withAttachment={...request,attachmentIds:["file-a"]};
    mocks.review.mockResolvedValue({...reviewed,attachmentIds:["file-a"]});
    mocks.attachmentRows.mockResolvedValue([file()]);
    const result=await reserveSponsorRecordDelivery(withAttachment);
    expect(result).toMatchObject({kind:"RESERVED",attempts:[{recipient:"a@example.com",status:"DRAFT"},{recipient:"b@example.com",status:"DRAFT"}]});
    expect(mocks.review).toHaveBeenCalledWith(withAttachment,{deferAttachmentValidationToReservation:true});
    expect(mocks.transaction).toHaveBeenCalledOnce();
    expect(mocks.transaction.mock.calls[0]![1]).toEqual({isolationLevel:"Serializable"});
    const rows: ReservedFixtureRow[]=mocks.createMany.mock.calls[0]![0].data;
    expect(rows[0].attachments?.recordDocumentSetV1).toMatch(/^[a-f0-9]{64}$/);
    expect(rows[0].attachments).not.toEqual(rows[1].attachments);
    expect(JSON.stringify(rows[0].attachments)).not.toMatch(/file.pdf|reply\+|example.com|communication\//);
    const links=rows.map((row:ReservedFixtureRow)=>({tenantId:"club-a",messageId:row.id,attachmentId:"file-a",sortOrder:0}));
    expect(mocks.linkMany).toHaveBeenCalledExactlyOnceWith({data:links});
    expect(mocks.createMany.mock.invocationCallOrder[0]).toBeLessThan(mocks.linkMany.mock.invocationCallOrder[0]);
    expect(mocks.attachmentRows.mock.invocationCallOrder[0]).toBeLessThan(mocks.createMany.mock.invocationCallOrder[0]);
    mocks.existing.mockResolvedValue(rows.map((row:ReservedFixtureRow)=>({...row,attachmentLinks:[{attachmentId:"file-a",sortOrder:0}]})));
    mocks.attachmentRows.mockResolvedValue([{...file(),messageLinks:links.map((link,index:number)=>({...link,message:{
      tenantId:"club-a",createdByUserId:"actor-a",direction:"OUTBOUND",channel:"EMAIL",provider:"resend",toAddresses:rows[index].toAddresses,
      thread:{tenantId:"club-a",targetType:"SPONSOR_ORGANISATION",targetId:"sponsor-a"},
    }}))}]);
    expect(await reserveSponsorRecordDelivery(withAttachment)).toEqual({...result, created:false});
    expect(mocks.createMany).toHaveBeenCalledOnce();
    expect(mocks.linkMany).toHaveBeenCalledOnce();
    mocks.existing.mockResolvedValueOnce(rows.map((row:ReservedFixtureRow)=>({...row,attachments:rows[0].attachments,attachmentLinks:[{attachmentId:"file-a",sortOrder:0}]})));
    await expect(reserveSponsorRecordDelivery(withAttachment)).rejects.toMatchObject({code:"INVALID_INPUT"});
    mocks.attachmentRows.mockResolvedValue([{...file(),messageLinks:[]}]);
    await expect(reserveSponsorRecordDelivery(withAttachment)).rejects.toMatchObject({code:"INVALID_INPUT"});
    expect(mocks.linkMany).toHaveBeenCalledOnce();
    mocks.review.mockResolvedValue(reviewed);
    await expect(reserveSponsorRecordDelivery(request)).rejects.toMatchObject({code:"INVALID_INPUT"});
    expect(mocks.createMany).toHaveBeenCalledOnce();
  });
  it("rejects incomplete new link creation within the transaction",async()=>{
    mocks.review.mockResolvedValue({...reviewed,attachmentIds:["file-a"]});
    mocks.attachmentRows.mockResolvedValue([file()]);
    mocks.linkMany.mockResolvedValue({count:1});
    await expect(reserveSponsorRecordDelivery({...request,attachmentIds:["file-a"]})).rejects.toMatchObject({code:"INVALID_INPUT"});
    expect(mocks.transaction).toHaveBeenCalledOnce();
    expect(mocks.linkMany).toHaveBeenCalledOnce();
  });
  it("does not query or link an attachment after current role revocation",async()=>{
    mocks.review.mockResolvedValue({...reviewed,attachmentIds:["file-a"]});
    mocks.guard.mockResolvedValue(false);
    await expect(reserveSponsorRecordDelivery({...request,attachmentIds:["file-a"]})).rejects.toMatchObject({code:"SEND_FORBIDDEN"});
    expect(mocks.attachmentRows).not.toHaveBeenCalled();
    expect(mocks.linkMany).not.toHaveBeenCalled();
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
    const rows: ReservedFixtureRow[]=mocks.createMany.mock.calls[0]![0].data.map((row:ReservedFixtureRow)=>({...row,status:"QUEUED",attachmentLinks:[]}));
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
    const rows: ReservedFixtureRow[]=mocks.createMany.mock.calls[0]![0].data.map((row:ReservedFixtureRow)=>({...row,attachmentLinks:[]}));
    mocks.transaction.mockRejectedValueOnce({code:"P2034"});mocks.existing.mockResolvedValueOnce(rows);
    expect(await reserveSponsorRecordDelivery(request)).toMatchObject({kind:"RESERVED",created:false});
    expect(mocks.createMany).toHaveBeenCalledTimes(1);
    mocks.transaction.mockRejectedValueOnce({code:"P2002"});
    await expect(reserveSponsorRecordDelivery(request)).rejects.toMatchObject({code:"INVALID_INPUT"});
    expect(mocks.createMany).toHaveBeenCalledTimes(1);
  });
  it("does not disclose an existing reservation after revocation, even on conflict recovery",async()=>{
    await reserveSponsorRecordDelivery(request);
    const rows: ReservedFixtureRow[]=mocks.createMany.mock.calls[0]![0].data.map((row:ReservedFixtureRow)=>({...row,attachmentLinks:[]}));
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

