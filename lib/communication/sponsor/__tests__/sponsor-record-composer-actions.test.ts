import { recordPageRevision } from "@/lib/communication/record-message-history";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { checkSponsorMessagesAction, loadSponsorMessageRecipientsAction, reviewSponsorMessageAction, reviewSponsorRecordDraftAction } from "@/lib/communication/sponsor/sponsor-record-composer-actions";
const mocks=vi.hoisted(()=>({auth:vi.fn(),tenant:vi.fn(),transaction:vi.fn(),authority:vi.fn(),viewer:vi.fn(),evidence:vi.fn(),review:vi.fn()}));
vi.mock("@/auth",()=>({auth:mocks.auth}));
vi.mock("@/lib/tenants/active-tenant",()=>({getActiveTenant:mocks.tenant}));
vi.mock("@/lib/db/prisma",()=>({prisma:{$transaction:mocks.transaction}}));
vi.mock("@/lib/communication/sponsor/sponsor-record-delivery-guard",()=>({hasSponsorRecordSendAuthority:mocks.authority,hasSponsorRecordViewAuthority:mocks.viewer}));
vi.mock("@/lib/communication/sponsor/sponsor-record-recipient-evidence",()=>({readSponsorRecordRecipientEvidence:mocks.evidence}));
vi.mock("@/lib/communication/sponsor/sponsor-record-message-review",()=>({reviewSponsorRecordMessage:mocks.review}));

const user={id:"user-a",activeTenantId:"tenant-a",effectiveUserId:"user-a"};
const tenant={id:"tenant-a",key:"a"};
const scope={tenantId:"tenant-a",tenantKey:"a",actorUserId:"user-a",targetId:"sponsor-a"};
const expected={tenantId:tenant.id,actorUserId:user.id};
const tx={sponsorOrganisation:{findFirst:vi.fn()},communicationMessage:{findFirst:vi.fn(),findMany:vi.fn()}};
const replyToMessageId="record-inbound-"+"a".repeat(64);
const receipt={threadId:"thread-a",messageIdHeader:"<original@example.test>"};
const candidates=[
  {email:"a@example.test",sources:[{kind:"COMPANY",label:"Firma"},{kind:"CONTACT",label:"Alex",linkedPerson:false,commercialEmailOptOut:false}]},
  {email:"b@example.test",sources:[{kind:"BILLING",label:"Rechnung"},{kind:"CONTACT",label:"Blocked",linkedPerson:false,commercialEmailOptOut:true}]},
  {email:"c@example.test",sources:[{kind:"CONTACT",label:"Private",linkedPerson:true,commercialEmailOptOut:false}]},
];
const emptyRevision = recordPageRevision([],false);
const input={sponsorId:"sponsor-a",selectedEmails:["a@example.test"],subject:"Question",bodyText:"Hello"};
describe("read-only record composer server actions",()=>{
  beforeEach(()=>{
    vi.resetAllMocks();
    tx.communicationMessage.findMany.mockResolvedValue([{id:replyToMessageId}]);
    mocks.auth.mockResolvedValue({user});
    mocks.tenant.mockResolvedValue(tenant);
    mocks.transaction.mockImplementation(async fn=>fn(tx));
    mocks.authority.mockResolvedValue(true);
    mocks.viewer.mockResolvedValue(true);
    tx.sponsorOrganisation.findFirst.mockResolvedValue({id:scope.targetId});
    mocks.evidence.mockResolvedValue({targetId:"sponsor-a",completeServerCandidateEvidence:true,candidates});
    mocks.review.mockResolvedValue({kind:"REVIEWED",recipients:[candidates[0]],subject:input.subject,bodyText:input.bodyText,attachmentIds:[]});
  });
  it.each(["actor","club","both"])("closes an old profile after a %s switch even when the new session is valid",async change=>{
    const id=change==="club"?user.id:"user-b";
    const activeTenantId=change==="actor"?tenant.id:"tenant-b";
    mocks.auth.mockResolvedValue({user:{id,activeTenantId,effectiveUserId:id}});
    mocks.tenant.mockResolvedValue({id:activeTenantId,key:"valid"});
    expect(await checkSponsorMessagesAction(expected,input.sponsorId,emptyRevision)).toBe("stopped");
    expect(await loadSponsorMessageRecipientsAction(expected,input.sponsorId)).toMatchObject({ok:false,accessDenied:true});
    expect(await reviewSponsorMessageAction(expected,input)).toMatchObject({ok:false,accessDenied:true});
    const {sponsorId,...draft}=input;
    expect(await reviewSponsorRecordDraftAction(expected,sponsorId,draft)).toMatchObject({ok:false,accessDenied:true});
    expect(mocks.transaction).not.toHaveBeenCalled();
    expect(mocks.evidence).not.toHaveBeenCalled();
    expect(mocks.review).not.toHaveBeenCalled();
  });
  it("closes a mounted composer on downgrade while preserving separately authorized reader access",async()=>{
    mocks.authority.mockResolvedValue(false);
    expect(await checkSponsorMessagesAction({...expected,composer:true},input.sponsorId,emptyRevision)).toBe("stopped");
    expect(mocks.authority).toHaveBeenCalledExactlyOnceWith(tx,scope);
    expect(mocks.viewer).not.toHaveBeenCalled();
    expect(tx.sponsorOrganisation.findFirst).not.toHaveBeenCalled();
    expect(tx.communicationMessage.findMany).not.toHaveBeenCalled();
    tx.communicationMessage.findMany.mockResolvedValue([]);
    expect(await checkSponsorMessagesAction({...expected,composer:false},input.sponsorId,emptyRevision)).toBe("unchanged");
    expect(mocks.viewer).toHaveBeenCalledExactlyOnceWith(tx,scope);
    expect(await loadSponsorMessageRecipientsAction(expected,input.sponsorId)).toMatchObject({ok:false,accessDenied:true});
    expect(mocks.evidence).not.toHaveBeenCalled();
  });
  it("requires the same active sponsor for composer checks without loading recipients or message contents",async()=>{
    tx.sponsorOrganisation.findFirst.mockResolvedValueOnce(null);
    expect(await checkSponsorMessagesAction({...expected,composer:true},input.sponsorId,emptyRevision)).toBe("stopped");
    expect(tx.sponsorOrganisation.findFirst).toHaveBeenCalledExactlyOnceWith({
      where:{tenantId:scope.tenantId,id:scope.targetId,status:"ACTIVE"},select:{id:true},
    });
    expect(tx.communicationMessage.findMany).not.toHaveBeenCalled();
    expect(mocks.evidence).not.toHaveBeenCalled();
  });
  it("compares the authorized page by revision without revealing another message, delivery detail or count", async () => {
    const check = (ids:unknown) => checkSponsorMessagesAction(expected, input.sponsorId,ids);
    const ids = Array.from({length:20}, (_,i) => "row-"+i);
    const rows = [...ids].reverse().map(id=>({id,status:"RECEIVED"}));
    tx.communicationMessage.findMany.mockResolvedValue(rows);
    expect(await check(recordPageRevision(rows,false))).toBe("unchanged");
    expect(mocks.viewer).toHaveBeenCalledExactlyOnceWith(tx, scope);
    expect(mocks.transaction.mock.calls[0]![1]).toEqual({isolationLevel:"RepeatableRead"});
    expect(tx.sponsorOrganisation.findFirst).toHaveBeenCalledExactlyOnceWith({
      where:{id:scope.targetId,tenantId:scope.tenantId},select:{id:true},
    });
    expect(tx.communicationMessage.findMany).toHaveBeenCalledExactlyOnceWith({
      where:{tenantId:"tenant-a",channel:"EMAIL",status:{not:"DRAFT"},
        thread:{tenantId:"tenant-a",targetType:"SPONSOR_ORGANISATION",targetId:"sponsor-a"}},
      select:{id:true,status:true},orderBy:[{createdAt:"desc"},{id:"desc"}],take:20,
    });
    expect(await check(recordPageRevision([...rows.slice(1),{id:"old",status:"RECEIVED"}],false))).toBe("changed");
    expect(await check(emptyRevision)).toBe("changed");
    tx.communicationMessage.findMany.mockResolvedValueOnce([]);
    expect(await check(emptyRevision)).toBe("unchanged");
    expect(mocks.authority).not.toHaveBeenCalled();
    expect(mocks.evidence).not.toHaveBeenCalled();
  });
  it("catches delivery changes, newly imported documents, clearance and quarantine on unchanged IDs", async () => {
    const target = input.sponsorId;
    const outbound = {id:"m1",status:"QUEUED"};
    tx.communicationMessage.findMany.mockResolvedValueOnce([{...outbound,status:"SENT"}]);
    expect(await checkSponsorMessagesAction(expected, target,recordPageRevision([outbound],false))).toBe("changed");
    const inbound = {id:"m2",status:"RECEIVED"};
    const message = (scanStatus:string) => ({...inbound, attachmentLinks:[{attachment:{
      id:"a1",lifecycleStatus:scanStatus==="CLEAN"?"READY":"QUARANTINED",scanStatus,
    }}]});
    const pending = message("PENDING");
    tx.communicationMessage.findMany.mockResolvedValue([pending]);
    expect(await checkSponsorMessagesAction(expected, target,recordPageRevision([inbound],true))).toBe("changed");
    const revision = recordPageRevision([pending],true);
    expect(await checkSponsorMessagesAction(expected, target,revision)).toBe("unchanged");
    for (const status of ["CLEAN","FAILED","QUARANTINED"]) {
      tx.communicationMessage.findMany.mockResolvedValueOnce([message(status)]);
      expect(await checkSponsorMessagesAction(expected, target,revision)).toBe("changed");
    }
    expect(tx.communicationMessage.findMany.mock.calls[1]![0].select).toEqual({
      id:true,status:true,attachmentLinks:{
        where:{tenantId:scope.tenantId,attachment:{is:{tenantId:scope.tenantId}}},
        take:11,orderBy:{sortOrder:"asc"},
        select:{attachment:{select:{id:true,lifecycleStatus:true,scanStatus:true}}},
      },
    });
  });
  it("stops invalid, foreign and revoked checks before reading history and hides unexpected errors", async () => {
    const check = (ids:unknown) => checkSponsorMessagesAction(expected, input.sponsorId,ids);
    for (const ids of [null, {}, "row", [], "x-"+"a".repeat(64), "t-"+"0".repeat(65), [null], ["a","a"], ["a/b"], Array.from({length:21},(_,i)=>String(i))]) {
      expect(await check(ids)).toBe("stopped");
    }
    expect(mocks.transaction).not.toHaveBeenCalled();
    mocks.viewer.mockResolvedValueOnce(false);
    expect(await check(emptyRevision)).toBe("stopped");
    expect(tx.sponsorOrganisation.findFirst).not.toHaveBeenCalled();
    tx.sponsorOrganisation.findFirst.mockResolvedValueOnce({id:"foreign"});
    expect(await check(emptyRevision)).toBe("stopped");
    tx.sponsorOrganisation.findFirst.mockResolvedValueOnce(null);
    expect(await check(emptyRevision)).toBe("stopped");
    expect(tx.communicationMessage.findMany).not.toHaveBeenCalled();
    mocks.transaction.mockRejectedValueOnce(new Error("private database details"));
    expect(await check(emptyRevision)).toBe("retry");
  });
  it("derives tenant/actor from the session and returns only explicitly eligible addresses and source labels",async()=>{
    expect(await loadSponsorMessageRecipientsAction(expected, input.sponsorId)).toEqual({ok:true,candidates:[{email:"a@example.test",labels:["Firma","Alex"]}],excludedCount:2});
    expect(mocks.authority).toHaveBeenCalledExactlyOnceWith(tx,scope);
    expect(mocks.evidence).toHaveBeenCalledExactlyOnceWith(tx,scope);
    expect(mocks.transaction.mock.calls[0]![1]).toEqual({isolationLevel:"Serializable"});
    expect(mocks.review).not.toHaveBeenCalled();
  });
  it.each([null,{user:{...user,isImpersonating:true}},{user:{...user,effectiveUserId:"other"}},{user:{...user,activeTenantId:"tenant-b"}}])("denies missing, impersonated or mismatched session %o",async session=>{
    mocks.auth.mockResolvedValue(session);
    expect(await checkSponsorMessagesAction(expected, input.sponsorId,emptyRevision)).toBe("stopped");
    expect(await loadSponsorMessageRecipientsAction(expected, input.sponsorId)).toMatchObject({ok:false});
    expect(await reviewSponsorMessageAction(expected, input)).toMatchObject({ok:false});
    expect(mocks.transaction).not.toHaveBeenCalled();
    expect(mocks.review).not.toHaveBeenCalled();
  });
  it("excludes internal routing mailboxes and redacts tokens in source names",async()=>{
    const route="reply+sce2-"+"a".repeat(48)+"@reply.example.test";
    mocks.evidence.mockResolvedValueOnce({targetId:"sponsor-a",completeServerCandidateEvidence:true,candidates:[
      {email:route,sources:[{kind:"BILLING",label:"Rechnung"}]},
      {email:"a@example.test",sources:[{kind:"CONTACT",label:"Test "+route}]},
    ]});
    expect(await loadSponsorMessageRecipientsAction(expected, input.sponsorId)).toEqual({ok:true,
      candidates:[{email:"a@example.test",labels:["Test [Antwortadresse]"]}],excludedCount:1});
    const result=await reviewSponsorMessageAction(expected, {...input,bodyText:"Reply-To: "+route});
    expect(result.ok).toBe(false);
    expect(JSON.stringify(result)).not.toContain(route);
    expect(mocks.review).not.toHaveBeenCalled();
  });
  it("does not reveal recipients after role denial or foreign/missing record",async()=>{
    mocks.authority.mockResolvedValueOnce(false);
    expect(await loadSponsorMessageRecipientsAction(expected, input.sponsorId)).toMatchObject({ok:false});
    expect(mocks.evidence).not.toHaveBeenCalled();
    mocks.evidence.mockResolvedValueOnce(null);
    expect(await loadSponsorMessageRecipientsAction(expected, input.sponsorId)).toMatchObject({ok:false});
    mocks.evidence.mockResolvedValueOnce({targetId:"foreign",completeServerCandidateEvidence:true,candidates});
    expect(await loadSponsorMessageRecipientsAction(expected, input.sponsorId)).toMatchObject({ok:false});
    mocks.authority.mockResolvedValueOnce(false);
    expect(await reviewSponsorMessageAction(expected, input)).toMatchObject({ok:false});
    expect(mocks.review).not.toHaveBeenCalled();
  });
  it("rejects partial evidence, forged IDs and overlong or attachment/sender/actor override payloads",async()=>{
    mocks.evidence.mockResolvedValueOnce({targetId:"sponsor-a",completeServerCandidateEvidence:false,candidates});
    expect(await loadSponsorMessageRecipientsAction(expected, input.sponsorId)).toMatchObject({ok:false});
    expect(await loadSponsorMessageRecipientsAction(expected, "a/b")).toMatchObject({ok:false});
    for(const raw of [null,{...input,tenantId:"tenant-b"},{...input,attachmentIds:["file"]},{...input,sender:"me"},{...input,selectedEmails:Array(26).fill("a@example.test")},{...input,bodyText:"x".repeat(20001)}]) {
      expect(await reviewSponsorMessageAction(expected, raw)).toMatchObject({ok:false});
    }
    expect(mocks.review).not.toHaveBeenCalled();
  });
  it("performs actual server review using trusted scope but returns no routing secrets or persisted send authorization",async()=>{
    expect(await reviewSponsorMessageAction(expected, input)).toEqual({ok:true,recipients:["a@example.test"],subject:"Question",bodyText:"Hello"});
    expect(mocks.review).toHaveBeenCalledExactlyOnceWith({tenantId:"tenant-a",tenantKey:"a",actorUserId:"user-a",sponsorOrganisationId:"sponsor-a",selectedEmails:input.selectedEmails,subject:input.subject,bodyText:input.bodyText,attachmentIds:[]});
    mocks.review.mockResolvedValueOnce({kind:"REJECTED",reason:"CONTACT_OPTED_OUT"});
    expect(await reviewSponsorMessageAction(expected, input)).toMatchObject({ok:false});
  });
  it("bound composer action still validates the untrusted target and rejects embedded record overrides",async()=>{
    const {sponsorId,...draft}=input;
    expect(await reviewSponsorRecordDraftAction(expected, sponsorId,draft)).toMatchObject({ok:true});
    expect(await reviewSponsorRecordDraftAction(expected, sponsorId,{...draft,sponsorId:"foreign"})).toMatchObject({ok:false});
    expect(await reviewSponsorRecordDraftAction(expected, "a/b",draft)).toMatchObject({ok:false});
    expect(mocks.review).toHaveBeenCalledTimes(1);
  });
  it("loads only the original known sender and rechecks the receipt at review",async()=>{
    const {sponsorId,...draft}=input;
    tx.communicationMessage.findFirst.mockResolvedValue({...receipt,fromAddress:"a@example.test"});
    mocks.evidence.mockResolvedValueOnce({targetId:sponsorId,completeServerCandidateEvidence:true,
      candidates:[...candidates,{email:"d@example.test",sources:[{kind:"BILLING",label:"Rechnung"}]}]});
    expect(await loadSponsorMessageRecipientsAction(expected, sponsorId,replyToMessageId)).toEqual({
      ok:true,candidates:[{email:"a@example.test",labels:["Firma","Alex"]}],excludedCount:0,
    });
    expect(tx.communicationMessage.findFirst).toHaveBeenCalledExactlyOnceWith({
      where:{id:replyToMessageId,tenantId:"tenant-a",channel:"EMAIL",direction:"INBOUND",status:"RECEIVED",
        provider:"resend",providerMessageId:{not:null},providerEventId:{not:null},
        thread:{tenantId:"tenant-a",targetType:"SPONSOR_ORGANISATION",targetId:sponsorId}},
      select:{fromAddress:true,messageIdHeader:true,threadId:true},
    });
    expect(await reviewSponsorRecordDraftAction(expected, sponsorId,{...draft,replyToMessageId})).toMatchObject({ok:true});
    expect(tx.communicationMessage.findFirst).toHaveBeenCalledTimes(2);
    tx.communicationMessage.findFirst.mockResolvedValue(null);
    expect(await reviewSponsorRecordDraftAction(expected, sponsorId,{...draft,replyToMessageId})).toMatchObject({ok:false});
    expect(mocks.review).toHaveBeenCalledTimes(1);
  });
  it("rejects substituted or multiple recipients and unavailable source rows",async()=>{
    tx.communicationMessage.findFirst.mockResolvedValue({...receipt,fromAddress:"d@example.test"});
    expect(await reviewSponsorMessageAction(expected, {...input,replyToMessageId})).toMatchObject({ok:false});
    expect(await reviewSponsorMessageAction(expected, {...input,replyToMessageId,selectedEmails:["d@example.test","a@example.test"]})).toMatchObject({ok:false});
    for(const fromAddress of ["b@example.test","c@example.test","d@example.test"]){
      tx.communicationMessage.findFirst.mockResolvedValue({...receipt,fromAddress});
      expect(await loadSponsorMessageRecipientsAction(expected, input.sponsorId,replyToMessageId)).toEqual({ok:true,candidates:[],excludedCount:0});
    }
    tx.communicationMessage.findFirst.mockResolvedValue(null);
    expect(await loadSponsorMessageRecipientsAction(expected, input.sponsorId,replyToMessageId)).toMatchObject({ok:false});
    expect(mocks.review).not.toHaveBeenCalled();
  });
  it("refuses ambiguous, malformed or secret parent headers without leaking them",async()=>{
    for(const messageIdHeader of [null,"not-a-message-id","<a@test>\r\nBcc:x@test","<reply+sce2-"+"b".repeat(48)+"@test>",
      "<sce2-"+"b".repeat(24)+"%20"+"b".repeat(24)+"@test>"]){
      tx.communicationMessage.findFirst.mockResolvedValue({...receipt,fromAddress:"a@example.test",messageIdHeader});
      expect((await loadSponsorMessageRecipientsAction(expected, input.sponsorId,replyToMessageId)).ok).toBe(false);
    }
    expect(tx.communicationMessage.findMany).not.toHaveBeenCalled();
    tx.communicationMessage.findFirst.mockResolvedValue({...receipt,fromAddress:"a@example.test"});
    tx.communicationMessage.findMany.mockResolvedValue([{id:replyToMessageId},{id:"other"}]);
    expect((await reviewSponsorMessageAction(expected, {...input,replyToMessageId})).ok).toBe(false);
    expect(tx.communicationMessage.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where:expect.objectContaining({threadId:"thread-a",tenantId:"tenant-a",
        messageIdHeader:{in:["<original@example.test>","original@example.test"]}}),
      take:2,select:{id:true},
    }));
    expect(mocks.review).not.toHaveBeenCalled();
  });
  it("checks role and source format before reading any receipt",async()=>{
    for (const id of [null,42,"legacy","record-inbound-"+"a".repeat(63),[replyToMessageId]]){
      expect(await loadSponsorMessageRecipientsAction(expected, input.sponsorId,id)).toMatchObject({ok:false});
      expect(await reviewSponsorMessageAction(expected, {...input,replyToMessageId:id})).toMatchObject({ok:false});
    }
    mocks.authority.mockResolvedValue(false);
    expect(await loadSponsorMessageRecipientsAction(expected, input.sponsorId,replyToMessageId)).toMatchObject({ok:false});
    expect(await reviewSponsorMessageAction(expected, {...input,replyToMessageId})).toMatchObject({ok:false});
    expect(tx.communicationMessage.findFirst).not.toHaveBeenCalled();
    expect(mocks.review).not.toHaveBeenCalled();
  });
  it("never returns private database error details",async()=>{
    mocks.transaction.mockRejectedValueOnce(new Error("secret payload"));
    expect(JSON.stringify(await loadSponsorMessageRecipientsAction(expected, input.sponsorId))).not.toContain("secret payload");
    mocks.review.mockRejectedValueOnce(new Error("secret payload"));
    expect(JSON.stringify(await reviewSponsorMessageAction(expected, input))).not.toContain("secret payload");
  });
});
