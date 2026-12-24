import { describe, expect, it } from "vitest";
import { verifyResendRecordReplyEvidence } from "@/lib/communication/providers/resend/record-reply-evidence";

const domain="reply.example.com";
const address="reply+sce2-"+"a".repeat(48)+"@"+domain;
const event={id:"email-a",from:"Contact <INFO@example.com>",to:[address],cc:[],bcc:[]};
const fetched={id:"email-a",from:"info@example.com",headerFrom:"Contact <info@example.com>",to:[address],
  authentication:{spf:"pass",dkim:"pass",dmarc:"pass"}};
const verify=(a=event,b=fetched)=>verifyResendRecordReplyEvidence(a,b,domain);
describe("Resend record-reply evidence boundary",()=>{
  it("binds verified event, retrieved message, direct routing address and authenticated domain",()=>{
    expect(verify()).toEqual({kind:"VERIFIED",fromAddress:"info@example.com",replyAddress:address});
    expect(verify(event,{...fetched,authentication:{spf:"gray",dkim:"pass",dmarc:"pass"}}).kind).toBe("VERIFIED");
  });
  it("preserves the legacy route without requiring new provider fields",()=>{
    expect(verifyResendRecordReplyEvidence({to:["reply+old@example.com"]},{to:["reply+old@example.com"]},domain)).toEqual({kind:"LEGACY"});
    const legacy={to:["reply+old@example.com","club@example.com"],cc:["family@example.com"]};
    expect(verifyResendRecordReplyEvidence(legacy,legacy,domain)).toEqual({kind:"LEGACY"});
  });
  it.each([
    {to:[address,"other@example.com"]}, {cc:["other@example.com"]}, {bcc:["other@example.com"]},
    {to:["other@example.com, Club <"+address+">"]},
    {from:"other@example.com, Contact <info@example.com>"},
    {from:"Contact <info@example.com>\r\nBcc: other@example.com"},
  ])("requires a direct one-to-one envelope on each side %#",change=>{
    expect(verifyResendRecordReplyEvidence({...event,...change},fetched,domain)).toEqual({kind:"REJECTED"});
    expect(verifyResendRecordReplyEvidence(event,{...fetched,...change},domain)).toEqual({kind:"REJECTED"});
  });
  it("accepts quoted display names and one direct recipient without leaking the display name",()=>{
    expect(verifyResendRecordReplyEvidence({...event,from:'"Customer, Test" <info@example.com>'},
      {...fetched,to:["Club <"+address+">"]},domain)).toEqual({kind:"VERIFIED",fromAddress:"info@example.com",replyAddress:address});
  });
  it("rejects missing or mismatched event IDs or From identities",()=>{
    for(const b of [{...fetched,id:"wrong"},{...fetched,from:"wrong@example.com"},{...fetched,headerFrom:"wrong@example.com"}]) {
      expect(verify(event,b).kind).toBe("REJECTED");
    }
    expect(verify({...event,from:""},fetched).kind).toBe("REJECTED");
  });
  it("rejects missing receiving-server evidence, spoofed or ambiguous domain results",()=>{
    for(const verdict of [null,{spf:"pass",dkim:"pass",dmarc:"fail"},{spf:"pass",dkim:"pass",dmarc:"gray"},{spf:"fail",dkim:"fail",dmarc:"pass"}]){
      expect(verifyResendRecordReplyEvidence(event,{...fetched,authentication:verdict},domain)).toEqual({kind:"REJECTED"});
    }
  });
  it("rejects a different capability, mixed legacy, wrong domain or CC-only routing",()=>{
    for(const to of [["reply+sce2-"+"b".repeat(48)+"@"+domain],[address,"reply+legacy@example.com"],[address.replace(domain,"wrong.example.com")],[]]){
      expect(verify(event,{...fetched,to}).kind).toBe("REJECTED");
    }
    expect(verifyResendRecordReplyEvidence({...event,to:[],cc:[address]},{...fetched,to:[],cc:[address]},domain)).toEqual({kind:"REJECTED"});
    expect(verifyResendRecordReplyEvidence({...event,cc:[address]},fetched,domain)).toEqual({kind:"REJECTED"});
  });
});

