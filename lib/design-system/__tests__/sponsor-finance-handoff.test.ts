import { describe, expect, it } from "vitest";
import { normalizeSponsorDetails, normalizeStructuredBillingAddress, completeSponsorBillingAddress } from "@/lib/sponsoring/sponsor-billing-details";
import { sponsorInvoiceRecipient } from "@/lib/sponsoring/engagements/recipient";
import { makeInvoicePreviewToken, verifyInvoicePreviewToken, PREVIEW_TTL_MS, type PreviewBinding } from "@/lib/sponsoring/engagements/preview-token";
import { schedule, revenueBreakdown, type Deal } from "@/lib/sponsoring/engagements/periods";

const address={street:"Teststrasse",houseNumber:"12",postalCode:"4000",city:"Basel",countryCode:"CH"};
const sponsor={id:"fixture",name:"Test Sponsor",contacts:[{email:"primary@example.invalid"}],...normalizeSponsorDetails({invoiceBillingAddress:address,invoiceEmail:"billing@example.invalid"})};
const register={address:{...address,street:"Old address"},email:"old@example.invalid",customer:true,archived:false};
describe("Sponsor Finance handoff",()=>{
 it("validates, normalizes and clears structured addresses as one unit",()=>{
   expect(normalizeStructuredBillingAddress({...address,countryCode:"ch"})).toEqual(address);
   expect(completeSponsorBillingAddress(sponsor)).toEqual(address);
   expect(normalizeSponsorDetails({invoiceBillingAddress:null})).toEqual({invoiceStreet:null,invoiceHouseNumber:null,invoicePostalCode:null,invoiceCity:null,invoiceCountryCode:null});
   expect(()=>normalizeStructuredBillingAddress({...address,city:""})).toThrow();
   expect(()=>normalizeStructuredBillingAddress({...address,street:"x".repeat(39)})).toThrow();
   expect(()=>normalizeStructuredBillingAddress({...address,street:"x\ny"})).toThrow();
   expect(normalizeSponsorDetails({invoiceAddress:"Unstructured old address"})).toEqual({invoiceAddress:"Unstructured old address"});
 });
 it("prioritizes dedicated details without parsing legacy addresses or mixing address sources",()=>{
   expect(sponsorInvoiceRecipient(sponsor,register)).toMatchObject({...address,email:"billing@example.invalid",billingAddressSource:"sponsor",billingEmailSource:"sponsor"});
   const legacy={id:"legacy",name:"Test",contacts:sponsor.contacts,invoiceAddress:"Do not parse me",invoiceStreet:"Incomplete"};
   expect(sponsorInvoiceRecipient(legacy,register)).toMatchObject({street:"Old address",email:"old@example.invalid",billingLegacyAddress:true,billingAddressSource:"register"});
   expect(sponsorInvoiceRecipient(legacy,{...register,email:""})).toMatchObject({email:"",billingEmailSource:"missing"});
   expect(sponsorInvoiceRecipient(legacy)).toMatchObject({street:"",email:"primary@example.invalid",billingAddressSource:"missing"});
   expect(sponsorInvoiceRecipient({...legacy,contacts:[...legacy.contacts,...legacy.contacts]})).toMatchObject({email:""});
 });
 it("binds approval to user, tenant, request, version, source and the exact recipient and amount",()=>{
   const binding:PreviewBinding={tenantId:"a",userId:"finance",requestId:"req",workflowVersion:2,day:"2026-12-23",sourceFingerprint:"original",snapshot:{issuer:{...address,name:"Test Club",iban:"CH9300762011623852957",vatId:""},debtor:sponsorInvoiceRecipient(sponsor),terms:{batch:"SP-req",title:"Cup",service:"2026",rate:"none",dueOn:"2027-01-23",amountMinor:30000}}};
   const now=1760000000000,secret="synthetic-only";
   const token=makeInvoicePreviewToken(binding,secret,now);
   expect(verifyInvoicePreviewToken(binding,token,secret,now+1)).toBe(true);
   for(const change of [{tenantId:"b"},{userId:"other"},{requestId:"other"},{workflowVersion:3},{sourceFingerprint:"changed"},{day:"2026-12-24"},{snapshot:{...binding.snapshot,debtor:{...binding.snapshot.debtor,email:"changed@example.invalid"}}},{snapshot:{...binding.snapshot,terms:{...binding.snapshot.terms,amountMinor:30100}}}])
     expect(verifyInvoicePreviewToken({...binding,...change},token,secret,now+1)).toBe(false);
   expect(verifyInvoicePreviewToken(binding,token,secret,now+PREVIEW_TTL_MS+1)).toBe(false);
   expect(verifyInvoicePreviewToken(binding,token.slice(0,-1)+(token.endsWith("a")?"b":"a"),secret,now)).toBe(false);
 });
 it("reports agreed, invoiced, paid, pending and overdue by scheduled year and engagement, not labels",()=>{
   const deal:Deal={id:"d1",sponsorId:"s",title:"Club sponsor",amountMinor:75000,annual:true,firstOn:"2026-01-01",endOn:"2027-12-31",costCenter:"club",benefit:"",display:false,eventId:null,sponsor:{name:"Test",status:"ACTIVE"},event:null,requests:[{id:"paid",period:"2026-01-01",state:"ISSUED",note:"",invoice:{number:"1",status:"PAID",dueOn:"2026-02-01",sentAt:null,amountMinor:74000}}]};
   const event:Deal={...deal,id:"d2",title:"Cup",amountMinor:30000,annual:false,eventId:"event-1",event:{title:"Cup"},requests:[{id:"pending",period:"2026-01-01",state:"QUESTION",note:"",invoice:null}]};
   const overdue:Deal={...event,id:"d3",requests:[{id:"open",period:"2026-01-01",state:"ISSUED",note:"",invoice:{number:"2",status:"OPEN",dueOn:"2026-01-31",sentAt:null,amountMinor:30000}}]};
   const voided:Deal={...event,id:"d4",requests:[{id:"void",period:"2026-01-01",state:"ISSUED",note:"",invoice:{number:"3",status:"VOID",dueOn:"2026-01-31",sentAt:null,amountMinor:30000}}]};
   const rows=schedule([deal,event,overdue,voided],"2026-12-23");
   expect(revenueBreakdown(rows,"event").find(r=>r.key==="event-1")).toMatchObject({agreed:90000,invoiced:30000,paid:0,open:30000,overdue:30000,pending:30000});
   expect(revenueBreakdown(rows,"year")).toMatchObject([{key:"2027",agreed:75000},{key:"2026",agreed:165000,invoiced:104000,paid:74000}]);
   expect(revenueBreakdown(rows,"sponsor")).toMatchObject([{key:"s",agreed:240000,invoiced:104000}]);
 });
});

it("preserves historical payment and pending review rows after shortening a contract",()=>{
 const deal:Deal={id:"d",contractId:"contract",contract:{status:"ACTIVE",startDate:"2025-01-01",endDate:"2025-12-31"},sponsorId:"s",title:"Sponsor",amountMinor:75000,annual:true,firstOn:"2025-01-01",endOn:"2025-12-31",costCenter:"club",benefit:"",display:false,eventId:null,sponsor:{name:"Test",status:"ACTIVE"},event:null,requests:[
  {id:"paid",period:"2026-01-01",state:"ISSUED",note:"",invoice:{number:"1",status:"PAID",dueOn:"2026-02-01",sentAt:null,amountMinor:75000}},
  {id:"question",period:"2027-01-01",state:"QUESTION",note:"",invoice:null}
 ]};
 expect(schedule([deal],"2027-02-01").map(r=>[r.period,r.status])).toEqual([["2025-01-01","Zu fakturieren"],["2026-01-01","Bezahlt"],["2027-01-01","Rückfrage"]]);
});
