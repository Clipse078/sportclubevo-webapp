import { RecordReplyEvidenceError } from "../record-reply-evidence";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { processRecordReplyFromResend } from "../record-reply-processing";

const deps = vi.hoisted(() => ({
  verify: vi.fn(), id: vi.fn(), normalize: vi.fn(), persist: vi.fn(),
  progress: vi.fn(), unlinked: vi.fn(), ingest: vi.fn(), scan: vi.fn(),
}));
vi.mock("@/lib/communication/providers/resend/webhook-verification", () => ({
  verifyResendWebhookPayload: deps.verify, getResendWebhookEventId: deps.id,
}));
vi.mock("@/lib/communication/providers/resend/received-normalization", () => ({
  normalizeResendEmailReceivedEvent: deps.normalize,
}));
vi.mock("@/lib/communication/record-inbound-persistence", () => ({persistVerifiedRecordReply: deps.persist}));
vi.mock("@/lib/communication/record-inbound-attachment-preparation", () => ({
  readRecordDocumentProgress: deps.progress, readVerifiedRecordInboundAttachmentContext: deps.unlinked,
}));
vi.mock("@/lib/communication/record-inbound-attachment-import", () => ({importVerifiedRecordInboundAttachments: deps.ingest}));
vi.mock("@/lib/communication/record-inbound-attachment-scan", () => ({scanQuarantinedRecordAttachment: deps.scan}));

const id = "11111111-1111-4111-8111-111111111111";
const to = ["reply+sce2-" + "a".repeat(48) + "@reply.example.test"];
const event = {type:"email.received",data:{email_id:id,to}};
const email = {providerMessageId:id,providerEventId:"evt_1",recordReplyEvidence:"RESEND_DMARC_BOUND",receivedAt:new Date()};
const receipt = {kind:"PERSISTED",messageId:"msg",threadId:"thread",tenantId:"tenant"};
const request = {rawPayload:"fixture",headers:new Headers(),webhookSecret:"fixture"};
const docs = {storage:{upload:vi.fn(),download:vi.fn(),delete:vi.fn()},listReceivedAttachments:vi.fn(),
  download:vi.fn(),scanner:{providerId:"fixture",scan:vi.fn()}};

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("EMAIL_INBOUND_DOMAIN","reply.example.test");
  deps.verify.mockReturnValue(event);
  deps.id.mockReturnValue("evt_1");
  deps.normalize.mockResolvedValue(email);
  deps.persist.mockResolvedValue(receipt);
});
afterEach(() => vi.unstubAllEnvs());

it("checks signatures, bounded input and event identity before any provider retrieval", async () => {
  deps.id.mockReturnValueOnce(null).mockReturnValueOnce("wrong\nkind");
  for (const input of [{...request,rawPayload:"ü".repeat(51000)},request,request]) {
    expect(await processRecordReplyFromResend(input)).toBe("IGNORED");
  }
  expect(deps.verify).not.toHaveBeenCalled();
  deps.verify.mockImplementationOnce(() => { throw new Error("private provider detail"); });
  expect(await processRecordReplyFromResend(request)).toBe("IGNORED");
  expect(deps.normalize).not.toHaveBeenCalled();
  expect(deps.persist).not.toHaveBeenCalled();
});

it.each([null,{...event,type:"email.sent"},...[
  {to:[]},{to:["reply+old@reply.example.test"]},{to:[...to,...to]},
  {cc:["third@example.test"]},{bcc:null},{to:[to[0]!.replace("example.test","other.test")]},
  {email_id:"../other"},
].map(change=>({...event,data:{...event.data,...change}}))])("leaves unrelated or ambiguous envelopes untouched %#",async value=>{
  deps.verify.mockReturnValue(value);
  expect(await processRecordReplyFromResend(request,docs)).toBe("IGNORED");
  expect(deps.normalize).not.toHaveBeenCalled();
  expect(deps.persist).not.toHaveBeenCalled();
});

it.each([null,...[{providerMessageId:"foreign"},{providerEventId:"foreign"},{recordReplyEvidence:null},
  {receivedAt:new Date("invalid")}].map(change=>({...email,...change}))])("requires independently bound provider evidence %#",async normalized=>{
  deps.normalize.mockResolvedValue(normalized);
  expect(await processRecordReplyFromResend(request,docs)).toBe("REVIEW_REQUIRED");
  expect(deps.persist).not.toHaveBeenCalled();
});

it("rejects mismatched signed attachment ids before persistence",async()=>{
  deps.verify.mockReturnValue({...event,data:{...event.data,attachments:[{id}]}});
  deps.normalize.mockResolvedValue({...email,attachments:[{id:"different"}]});
  expect(await processRecordReplyFromResend(request,docs)).toBe("REVIEW_REQUIRED");
  expect(deps.persist).not.toHaveBeenCalled();
});
it("records plain messages and verifies text-only replay against the persisted snapshot",async()=>{
  expect(await processRecordReplyFromResend(request)).toBe("RECORDED");
  deps.persist.mockResolvedValue({...receipt,kind:"DUPLICATE"});
  deps.unlinked.mockResolvedValueOnce(null).mockResolvedValueOnce({targetId:"record",metadata:null});
  expect(await processRecordReplyFromResend(request)).toBe("REVIEW_REQUIRED");
  expect(await processRecordReplyFromResend(request)).toBe("RECORDED");
  expect(deps.ingest).not.toHaveBeenCalled();
});
it("does not open private storage on a conflict, uncertain receipt or failed lookup",async()=>{
  deps.normalize.mockResolvedValue({...email,attachments:[{id}]});
  deps.persist.mockResolvedValueOnce({kind:"IDEMPOTENCY_CONFLICT"}).mockResolvedValueOnce({kind:"UNKNOWN_TOKEN"})
    .mockRejectedValueOnce(new Error("private")).mockResolvedValueOnce({...receipt,kind:"DUPLICATE"});
  deps.progress.mockResolvedValueOnce(null);
  for (const status of ["REVIEW_REQUIRED","REVIEW_REQUIRED","RETRY","REVIEW_REQUIRED"]) {
    expect(await processRecordReplyFromResend(request,docs)).toBe(status);
  }
  expect(deps.ingest).not.toHaveBeenCalled();
  expect(deps.scan).not.toHaveBeenCalled();
});
it("continues an interrupted import only after a fresh verified read and checks only outstanding documents",async()=>{
  deps.normalize.mockResolvedValue({...email,attachments:[{id},{id:id.replace("1111","2222")}]});
  deps.persist.mockResolvedValue({...receipt,kind:"DUPLICATE"});
  deps.progress.mockResolvedValueOnce({kind:"UNLINKED"}).mockResolvedValueOnce({kind:"UNLINKED"})
    .mockResolvedValueOnce({kind:"LINKED",sponsorId:"s",pending:["pending"],blocked:1});
  deps.ingest.mockResolvedValueOnce({kind:"RETRY"}).mockResolvedValueOnce({kind:"QUARANTINED",count:2});
  deps.scan.mockResolvedValue("CLEARED");
  expect(await processRecordReplyFromResend(request,docs)).toBe("RETRY");
  expect(deps.scan).not.toHaveBeenCalled();
  expect(await processRecordReplyFromResend(request,docs)).toBe("BLOCKED");
  expect(deps.scan).toHaveBeenCalledExactlyOnceWith({
    tenantId:"tenant",threadId:"thread",messageId:"msg",sponsorId:"s",attachmentId:"pending",
  },docs.storage,docs.scanner);
});

it("separates invalid identity evidence from transient receiving failures", async()=>{
  deps.normalize.mockRejectedValueOnce(new RecordReplyEvidenceError()).mockRejectedValueOnce(new Error("transient"));
  expect(await processRecordReplyFromResend(request,docs)).toBe("REVIEW_REQUIRED");
  expect(await processRecordReplyFromResend(request,docs)).toBe("RETRY");
  expect(deps.persist).not.toHaveBeenCalled();
});

it.each([
  {files:[null]}, {files:[{id:""}]}, {files:[{id},{id}]},
  {files:[{id:id.replace("1111","aaaa")},{id:id.replace("1111","AAAA")}]},
  {files:Array.from({length:11},(_,i)=>({id:id.replace("1111",String(i).padStart(4,"0"))}))}
])("requires an intact bounded attachment list before retrieving or persisting a record %#",async({files})=>{
  deps.verify.mockReturnValueOnce({...event,data:{...event.data,attachments:files}});
  expect(await processRecordReplyFromResend(request,docs)).toBe("REVIEW_REQUIRED");
  expect(deps.normalize).not.toHaveBeenCalled();
  deps.normalize.mockResolvedValueOnce({...email,attachments:files});
  expect(await processRecordReplyFromResend(request,docs)).toBe("REVIEW_REQUIRED");
  expect(deps.persist).not.toHaveBeenCalled();
  expect(deps.ingest).not.toHaveBeenCalled();
  expect(deps.scan).not.toHaveBeenCalled();
});
