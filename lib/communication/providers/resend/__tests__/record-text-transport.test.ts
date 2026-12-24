import {afterEach,beforeEach,expect,it,vi} from "vitest";
const mocks=vi.hoisted(()=>({domains:vi.fn(),send:vi.fn()}));
vi.mock("resend",()=>({Resend:class {domains={list:mocks.domains};emails={send:mocks.send}}}));
import {sendMail,MailConfigurationError} from "@/lib/email/mailer";
import {createRecordDocumentResendTransport,createRecordTextResendTransport} from "@/lib/communication/providers/resend/record-text-transport";
import {RECORD_DELIVERY_ATTEMPT_TAG} from "@/lib/communication/record-delivery-plan";

const attemptId="record-delivery-"+"a".repeat(64)+"-00";
const message={idempotencyKey:attemptId,from:"Club <club@example.com>",to:"sponsor@example.com",
  replyTo:"reply+sce2-"+"b".repeat(48)+"@reply.example.com",subject:"Sponsor agreement",text:"Good morning\n<not HTML>",
  tags:[{name:RECORD_DELIVERY_ATTEMPT_TAG,value:attemptId}] as const};
const transport=createRecordTextResendTransport(sendMail);
beforeEach(()=>{
  vi.resetAllMocks();vi.stubEnv("EMAIL_INBOUND_DOMAIN","reply.example.com");
  vi.stubEnv("RESEND_API_KEY","synthetic-key");vi.stubEnv("EMAIL_FROM","Platform <platform@example.com>");
  vi.stubEnv("VERCEL_TARGET_ENV","");vi.stubEnv("ACCEPTANCE_ENABLED_EXTERNAL_PROVIDERS","");
  mocks.domains.mockResolvedValue({data:{has_more:false,data:[{name:"example.com",status:"verified",capabilities:{sending:"enabled"}}]},error:null});
  mocks.send.mockResolvedValue({data:{id:"provider-message-id"},error:null});
});
afterEach(()=>vi.unstubAllEnvs());

it("passes exact reviewed plain-text envelope, tag and idempotency through shared mailer without HTML, CC, BCC or attachment payload",async()=>{
  expect(await transport(message)).toEqual({provider:"resend",providerMessageId:"provider-message-id"});
  expect(mocks.send).toHaveBeenCalledOnce();
  const [payload,options]=mocks.send.mock.calls[0];
  expect(payload).toMatchObject({from:message.from,to:message.to,replyTo:message.replyTo,subject:message.subject,text:message.text,tags:message.tags});
  expect(payload).not.toHaveProperty("html");expect(payload.cc).toBeUndefined();expect(payload.bcc).toBeUndefined();
  expect(payload.attachments).toBeUndefined();expect(payload.headers).toBeUndefined();
  expect(options).toEqual({idempotencyKey:attemptId});
});
it.each([
  {...message,idempotencyKey:"bad"},
  {...message,to:message.replyTo},
  {...message,from:message.replyTo},
  {...message,text:"Forwarded: "+encodeURIComponent(message.replyTo)},
  {...message,text:"Forwarded: reply+"+"a".repeat(48)+"@reply.example.test"},
  {...message,to:"reply+"+"c".repeat(48)+"@reply.example.test"},
  {...message,text:"Quoted: "+message.replyTo.slice(0,25)+"\r\n> "+message.replyTo.slice(25)},
  {...message,text:"Quoted: "+message.replyTo.slice(0,25)+"\u200b"+message.replyTo.slice(25)},
  {...message,subject:message.replyTo},
  {...message,tags:[]},
  {...message,tags:[{name:RECORD_DELIVERY_ATTEMPT_TAG,value:"other"}]},
  {...message,from:"bad\nBcc: other@example.com"},
  {...message,to:"other@example.com,person@example.com"},
  {...message,replyTo:"reply+old@reply.example.com"},
  {...message,replyTo:message.replyTo.replace("reply.example.com","foreign.example.com")},
  {...message,subject:"Bad\nBcc: other@example.com"},
  {...message,text:"\x00"},
])("rejects malformed envelope prior to provider",async invalid=>{
  await expect(transport(invalid as typeof message)).rejects.toThrow("Invalid reviewed record delivery envelope");
  expect(mocks.domains).not.toHaveBeenCalled();expect(mocks.send).not.toHaveBeenCalled();
});
it("does not send if exact tenant sender is no longer verified",async()=>{
  mocks.domains.mockResolvedValueOnce({data:{data:[],has_more:false},error:null});
  await expect(transport(message)).rejects.toBeInstanceOf(MailConfigurationError);
  expect(mocks.send).not.toHaveBeenCalled();
});
it("honors existing acceptance side effect gate with copied credentials",async()=>{
  vi.stubEnv("VERCEL_TARGET_ENV","acceptance");
  await expect(transport(message)).rejects.toBeInstanceOf(MailConfigurationError);
  expect(mocks.send).not.toHaveBeenCalled();
});
it("rejects mismatched confirmation from injected transport, never retries",async()=>{
  const injected=vi.fn().mockResolvedValue({from:"Platform <platform@example.com>",providerMessageId:"provider-id"});
  await expect(createRecordTextResendTransport(injected)(message)).rejects.toThrow("confirmation unavailable");
  expect(injected).toHaveBeenCalledOnce();
});

const documentTransport=createRecordDocumentResendTransport(sendMail);
const file={filename:"sponsor.txt",contentType:"text/plain",content:Buffer.from("abc")};
it("uses the shared mailer for a singleton, private document envelope",async()=>{
  const envelope={...message,attachments:[{...file,cid:"injected",path:"https://invalid.example"}]};
  await expect(transport(envelope)).rejects.toThrow("document-capable");
  expect(mocks.send).not.toHaveBeenCalled();
  await documentTransport(envelope);
  expect(mocks.send).toHaveBeenCalledOnce();
  const [payload,options]=mocks.send.mock.calls[0];
  expect(payload.attachments).toEqual([{...file,contentDisposition:"attachment",contentId:undefined}]);
  expect(payload.to).toBe(message.to);
  expect(payload.replyTo).toBe(message.replyTo);
  expect(payload.tags).toEqual(message.tags);
  expect(options).toEqual({idempotencyKey:attemptId});
});
it.each(["empty","too-many","invalid-name","invalid-type","no-content","url","inline-control","invalid-to","wrong-tag"])(
  "denies %s before reaching the shared transport",async kind=>{
    const entry={...file};
    const candidate={...message,attachments:[entry]};
    if(kind==="empty")candidate.attachments=[];
    if(kind==="too-many")candidate.attachments=Array(11).fill(file);
    if(kind==="invalid-name")entry.filename="../file.txt";
    if(kind==="invalid-type")entry.contentType="text/plain\nBcc: test";
    if(kind==="no-content")entry.content=Buffer.alloc(0);
    if(kind==="url")Object.assign(entry,{content:"https://invalid.example"});
    if(kind==="inline-control")entry.filename="file\u202etxt";
    if(kind==="invalid-to")candidate.to="other@example.com,person@example.com";
    if(kind==="wrong-tag")Object.assign(candidate,{tags:[]});
    await expect(documentTransport(candidate)).rejects.toThrow();
    expect(mocks.send).not.toHaveBeenCalled();
    expect(mocks.domains).not.toHaveBeenCalled();
  });

it("does not forward a private reply route in an attachment name",async()=>{
  await expect(documentTransport({...message,attachments:[{...file,filename:message.replyTo+".pdf"}]})).rejects.toThrow();
  expect(mocks.send).not.toHaveBeenCalled();
});

it("passes only the immediate parent through the shared mailer for plain and document replies", async()=>{
  const replyParent="<reply-1@example.test>";
  await transport({...message,replyParent});
  await documentTransport({...message,replyParent,attachments:[file]});
  expect(mocks.send).toHaveBeenCalledTimes(2);
  for(const [payload] of mocks.send.mock.calls) {
    expect(payload.headers).toEqual({"In-Reply-To":replyParent,References:replyParent});
    expect(payload.to).toBe(message.to);
    expect(payload.cc).toBeUndefined();
    expect(payload.bcc).toBeUndefined();
  }
});

it.each(["","<malformed>", "bare@test", "<a@test>\r\nBcc:evil@test", "<reply+sce2-"+"b".repeat(48)+"@reply.example.com>"])(
  "blocks non-canonical or private parent %s before provider lookup",async replyParent=>{
    await expect(transport({...message,replyParent})).rejects.toThrow("Invalid record reply parent");
    expect(mocks.domains).not.toHaveBeenCalled();
    expect(mocks.send).not.toHaveBeenCalled();
  });
