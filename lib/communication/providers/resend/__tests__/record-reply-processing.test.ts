import { RecordReplyEvidenceError } from "../record-reply-evidence";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { pollSponsorReply, processRecordReplyFromResend, resumeVerifiedRecordScans } from "../record-reply-processing";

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
afterEach(() => {vi.unstubAllEnvs(); vi.unstubAllGlobals();});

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

function source(count: number) {
  return {receipt, email:{
    ...email, recordReplyEvidence:"RESEND_DMARC_BOUND" as const,provider:"resend",toAddresses:to,
    ccAddresses:[],bccAddresses:[],fromAddress:"sender@example.test",subject:null,bodyText:"answer",
    bodyHtml:null,messageIdHeader:null,inReplyTo:null,references:null,
    attachments:Array.from({length:count},(_,i)=>({
      id:id.slice(0,-2)+String(i).padStart(2,"0"),filename:"test.txt",contentType:"text/plain",
      contentDisposition:"attachment",contentId:null,size:12,
    })),
  }};
}

it("limits each pass to two private scans and moves past unavailable workers without redelivery",async()=>{
  const valid=source(10);
  const pending=Array.from({length:10},(_,i)=>"f"+i);
  deps.normalize.mockResolvedValue(valid.email);
  deps.persist.mockResolvedValue({...receipt,kind:"DUPLICATE"});
  deps.progress.mockResolvedValue({kind:"LINKED",sponsorId:"s",pending,blocked:0});
  deps.scan.mockResolvedValue("RETRY");
  expect(await processRecordReplyFromResend(request,docs)).toBe("SCAN_PENDING");
  expect(deps.scan).toHaveBeenCalledTimes(2);
  for (let attempt=1;attempt<5;attempt++) {
    expect(await resumeVerifiedRecordScans(valid,docs,attempt)).toBe("SCAN_PENDING");
    expect(deps.scan).toHaveBeenCalledTimes((attempt+1)*2);
  }
  expect(deps.scan.mock.calls.map(([target])=>target.attachmentId)).toEqual(pending);
  expect(deps.progress).toHaveBeenCalledTimes(5);
  expect(deps.verify).toHaveBeenCalledOnce();
  expect(deps.normalize).toHaveBeenCalledOnce();
  expect(deps.persist).toHaveBeenCalledOnce();
  expect(deps.ingest).not.toHaveBeenCalled();
});
it("requires a fresh receipt for every attempt and escalates ambiguous binding or exhausted recovery",async()=>{
  const valid=source(2);
  for(const n of [0,-1,NaN,1.5,11]) expect(await resumeVerifiedRecordScans(valid,docs,n)).toBe("REVIEW_REQUIRED");
  expect(await resumeVerifiedRecordScans(source(0),docs,1)).toBe("REVIEW_REQUIRED");
  const changed=source(2);
  changed.email.attachments[1]!.id=changed.email.attachments[0]!.id;
  expect(await resumeVerifiedRecordScans(changed,docs,1)).toBe("REVIEW_REQUIRED");
  expect(deps.progress).not.toHaveBeenCalled();
  deps.progress.mockResolvedValueOnce(null).mockResolvedValueOnce({kind:"UNLINKED"})
    .mockRejectedValueOnce(new Error("private"));
  for(const state of ["REVIEW_REQUIRED","REVIEW_REQUIRED","RETRY"]) {
    expect(await resumeVerifiedRecordScans(valid,docs,1)).toBe(state);
  }
  expect(deps.scan).not.toHaveBeenCalled();
  expect(deps.ingest).not.toHaveBeenCalled();
  expect(deps.persist).not.toHaveBeenCalled();
  expect(deps.normalize).not.toHaveBeenCalled();
});
it("keeps failed files private, retries only outstanding links and retains blocked outcomes",async()=>{
  const valid=source(2);
  const linked={kind:"LINKED",sponsorId:"s",pending:["first","second"],blocked:0};
  deps.progress.mockResolvedValueOnce(linked).mockResolvedValueOnce({...linked,pending:["first"],blocked:1})
    .mockResolvedValueOnce({...linked,pending:[],blocked:1});
  deps.scan.mockRejectedValueOnce(new Error("private")).mockResolvedValueOnce("BLOCKED").mockResolvedValueOnce("CLEARED");
  expect(await resumeVerifiedRecordScans(valid,docs,1)).toBe("SCAN_PENDING");
  expect(await resumeVerifiedRecordScans(valid,docs,2)).toBe("BLOCKED");
  expect(await resumeVerifiedRecordScans(valid,docs,3)).toBe("BLOCKED");
  expect(deps.scan.mock.calls.map(([target])=>target.attachmentId)).toEqual(["first","second","first"]);
  deps.progress.mockResolvedValueOnce({...linked,pending:["second"]});
  deps.scan.mockResolvedValueOnce("UNAVAILABLE");
  expect(await resumeVerifiedRecordScans(valid,docs,4)).toBe("REVIEW_REQUIRED");
});

it("stops retrying after the final attempt without exposing the underlying failure",async()=>{
  const valid=source(2);
  deps.progress.mockRejectedValueOnce(new Error("private")).mockResolvedValueOnce({
    kind:"LINKED",sponsorId:"s",pending:["first"],blocked:0,
  });
  deps.scan.mockResolvedValueOnce("RETRY");
  expect(await resumeVerifiedRecordScans(valid,docs,10)).toBe("REVIEW_REQUIRED");
  expect(await resumeVerifiedRecordScans(valid,docs,10)).toBe("REVIEW_REQUIRED");
  expect(deps.scan).toHaveBeenCalledOnce();
});

it("retains the original receipt and manifest while revalidating a recovery pass",async()=>{
  const input=structuredClone(source(1));
  const original=structuredClone(input);
  deps.progress.mockResolvedValueOnce({kind:"LINKED",sponsorId:"s",pending:["first"],blocked:0});
  deps.scan.mockResolvedValueOnce("CLEARED");
  const pending=resumeVerifiedRecordScans(input,docs,1);
  input.receipt.tenantId="other";
  input.receipt.threadId="another-thread";
  input.receipt.messageId="another-message";
  input.email.attachments[0]!.id="different";
  input.email.toAddresses.length=0;
  expect(await pending).toBe("RECORDED");
  expect(deps.progress).toHaveBeenCalledWith(original);
  expect(deps.scan).toHaveBeenCalledWith({
    tenantId:"tenant",threadId:"thread",messageId:"msg",sponsorId:"s",attachmentId:"first",
  },docs.storage,docs.scanner);
});

it("never persists a late normalized reply and re-verifies a later receipt attempt",async()=>{
  vi.useFakeTimers();
  try{
    let finish!:()=>void;
    deps.normalize.mockImplementationOnce(()=>new Promise(resolve=>{finish=()=>resolve(email)}));
    const result=processRecordReplyFromResend(request,docs);
    await vi.advanceTimersByTimeAsync(15_000);
    expect(await result).toBe("RETRY");
    finish();
    await vi.advanceTimersByTimeAsync(1);
    expect(deps.persist).not.toHaveBeenCalled();
    expect(deps.ingest).not.toHaveBeenCalled();
    expect(deps.scan).not.toHaveBeenCalled();
    expect(await processRecordReplyFromResend(request,docs)).toBe("RECORDED");
    expect(deps.verify).toHaveBeenCalledTimes(2);
    expect(deps.persist).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  }finally{vi.useRealTimers()}
});

const pilot={sender:"tester@example.org",tenantId:"tenant",address:to[0],sentAt:new Date(0)};
const listed={id,to,from:pilot.sender,cc:[],bcc:[],created_at:new Date().toISOString(),attachments:[]};
function listFixture(rows:unknown[],more=false){
  vi.stubEnv("RESEND_RECEIVING_API_KEY","fixture");
  const lookup=vi.fn().mockResolvedValue({ok:true,json:async()=>({object:"list",has_more:more,data:rows})});
  vi.stubGlobal("fetch",lookup);
  return lookup;
}
it("filters by exact encoded reply address and binds the independently normalized copy to its tenant",async()=>{
  const lookup=listFixture([listed]);
  deps.normalize.mockResolvedValue({...email,providerEventId:"resend_poll_"+id});
  expect(await pollSponsorReply(pilot)).toBe("RECORDED");
  const url=lookup.mock.calls[0][0] as URL;
  expect(url.searchParams.get("to")).toBe(to[0]);
  expect(url.search).toContain("reply%2B");
  expect(deps.persist).toHaveBeenCalledWith(expect.objectContaining({providerMessageId:id}),"tenant");
  expect(deps.verify).not.toHaveBeenCalled();
});
it("never polls unscoped or accepts copies, unrelated recipients, duplicate candidates or unscanned files",async()=>{
  const lookup=listFixture([listed]);
  expect(await pollSponsorReply({...pilot,address:""})).toBe("IGNORED");
  expect(lookup).not.toHaveBeenCalled();
  for(const bad of [{cc:["extra@example.org"]},{bcc:["extra@example.org"]},{from:"other@example.org"},{to:["other@example.org"]}]){
    listFixture([{...listed,...bad}]);
    expect(await pollSponsorReply(pilot)).toBe("IGNORED");
  }
  listFixture([listed,listed]);
  expect(await pollSponsorReply(pilot)).toBe("REVIEW_REQUIRED");
  listFixture([{...listed,attachments:[{id}]}]);
  expect(await pollSponsorReply(pilot)).toBe("SCAN_PENDING");
  expect(deps.normalize).not.toHaveBeenCalled();
  expect(deps.persist).not.toHaveBeenCalled();
});
it("rejects a mismatched or unauthenticated provider copy",async()=>{
  listFixture([listed]);
  deps.normalize.mockResolvedValue({...email,providerEventId:"resend_poll_"+id,recordReplyEvidence:undefined});
  expect(await pollSponsorReply(pilot)).toBe("REVIEW_REQUIRED");
  expect(deps.persist).not.toHaveBeenCalled();
});

it("text-only mode registers a verified reply without signature images, HTML or download calls",async()=>{
  listFixture([{...listed,attachments:[{id}]}]);
  deps.normalize.mockResolvedValue({...email,providerEventId:"resend_poll_"+id,bodyText:"design erhalten",
    bodyHtml:"<img src='cid:signature'>",attachments:[{id}]});
  const isolated={...docs,textOnly:true,scanner:undefined};
  expect(await pollSponsorReply(pilot,isolated)).toBe("RECORDED_WITHOUT_FILES");
  expect(deps.persist).toHaveBeenCalledWith(expect.objectContaining({
    bodyText:"design erhalten",bodyHtml:null,attachments:null
  }),"tenant");
  for(const call of [docs.listReceivedAttachments,docs.download,deps.ingest,deps.scan]) expect(call).not.toHaveBeenCalled();
});
it("text-only mode holds mail with no plain-text body for review",async()=>{
  listFixture([listed]);
  deps.normalize.mockResolvedValue({...email,providerEventId:"resend_poll_"+id,bodyHtml:"<p>html</p>",bodyText:null});
  expect(await pollSponsorReply(pilot,{...docs,textOnly:true})).toBe("REVIEW_REQUIRED");
  expect(deps.persist).not.toHaveBeenCalled();
});
