import { describe, expect, it } from "vitest";
import { SPONSOR_CONTEXT_MAX_EXPLICIT_RECIPIENTS, validateSponsorContextRecipientSelection as select } from "@/lib/communication/sponsor/sponsor-context-recipient-selection";
import type { KnownEmailCandidate } from "@/lib/communication/known-email-candidates";
import type { SponsorContextEmailSource } from "@/lib/communication/sponsor/sponsor-context-email-candidates";
const company:KnownEmailCandidate<SponsorContextEmailSource>={email:"info@example.com",sources:[{kind:"COMPANY",label:"Firmen-E-Mail"}]};
const billing:KnownEmailCandidate<SponsorContextEmailSource>={email:"billing@example.com",sources:[{kind:"BILLING",label:"Rechnungs-E-Mail"}]};
const contact=(optOut:boolean,linkedPerson:boolean):KnownEmailCandidate<SponsorContextEmailSource>=>({email:"info@example.com",sources:[{kind:"CONTACT",label:"Kontaktperson",contactId:"c1",commercialEmailOptOut:optOut,linkedPerson}]});
const resolve=(emails:string[],candidates:KnownEmailCandidate<SponsorContextEmailSource>[]=[company,billing],complete=true)=>select({selectedEmails:emails,candidates,completeServerCandidateEvidence:complete});
describe("sponsor contextual explicit recipient selection evidence",()=>{
  it("keeps only explicitly selected addresses and deduplicates case/whitespace",()=>{
    expect(resolve([" INFO@EXAMPLE.COM ","info@example.com"],[company,billing,contact(false,false)])).toEqual({kind:"SELECTED",recipients:[{email:company.email,sources:[...company.sources,...contact(false,false).sources]}]});
    expect(resolve([billing.email])).toEqual({kind:"SELECTED",recipients:[billing]});
  });
  it("fails closed on incomplete contact evidence even for known company addresses",()=>{
    expect(resolve([company.email],[company],false)).toEqual({kind:"REJECTED",reason:"INCOMPLETE_EVIDENCE"});
  });
  it("a second source never overrides the contact opt-out",()=>{
    expect(resolve([company.email],[company,billing,contact(true,false)])).toEqual({kind:"REJECTED",reason:"CONTACT_OPTED_OUT"});
  });
  it("linked persons cannot bypass canonical safeguarding through duplicate addresses",()=>{
    expect(resolve([company.email],[company,contact(false,true)])).toEqual({kind:"REJECTED",reason:"LINKED_PERSON_REQUIRES_CANONICAL_POLICY"});
  });
  it("rejects arbitrary, stale and injected selections atomically, not partial sends",()=>{
    expect(resolve([company.email,"unknown@example.com"])).toEqual({kind:"REJECTED",reason:"UNKNOWN_ADDRESS"});
    expect(resolve([company.email+"\r\n"])).toEqual({kind:"REJECTED",reason:"INVALID_ADDRESS"});
    expect(resolve([company.email+","+billing.email])).toEqual({kind:"REJECTED",reason:"INVALID_ADDRESS"});
  });
  it("rejects empty and oversized selections",()=>{
    expect(resolve([])).toEqual({kind:"REJECTED",reason:"EMPTY_SELECTION"});
    expect(resolve(Array(SPONSOR_CONTEXT_MAX_EXPLICIT_RECIPIENTS+1).fill(company.email))).toEqual({kind:"REJECTED",reason:"TOO_MANY"});
  });
});
