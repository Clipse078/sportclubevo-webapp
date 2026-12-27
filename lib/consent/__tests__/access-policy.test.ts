import {describe,expect,it} from "vitest";
import {PERMISSIONS as P} from "@/lib/permissions/permissions";
import {consentCampaignKeys,consentCsvRoutingKeys,consentEffectiveAccess} from "../access-policy";
const sources=(tenant:readonly string[],denied:string[]=[])=>({tenant,denied:new Set(denied)});
describe("consent effective workflow rights",()=>{
 it("does not equate a campaign grant or club admin with private contact or audit access",()=>{
  expect(consentEffectiveAccess(sources([P.CONSENT_LINK_ISSUE])).campaign).toBe(false);
  expect(consentEffectiveAccess(sources([P.USERS_MANAGE_MEMBERSHIPS])).reviewAuthority).toBe(false);
  expect(consentEffectiveAccess(sources(consentCampaignKeys))).toMatchObject({campaign:true,campaignAudit:false,reviewAuthority:false,bindCsvRoute:false});
 });
 it("requires all independent read and mutation permissions and preserves explicit denials",()=>{
  const all=[...consentCsvRoutingKeys,P.CONSENT_AUDIT_VIEW,P.CONSENT_TEMPLATE_APPROVE,P.CONSENT_DECISION_RECORD];
  expect(consentEffectiveAccess(sources(all))).toEqual({campaign:true,campaignAudit:true,reviewAuthority:true,reviewSelfRoute:true,bindCsvRoute:true,approveTemplate:true,recordDecision:true});
  expect(consentEffectiveAccess(sources(all,[P.PEOPLE_CONTACT_MANAGE]))).toMatchObject({campaign:true,reviewSelfRoute:true,bindCsvRoute:false});
  expect(consentEffectiveAccess(sources(all,[P.CONSENT_EVIDENCE_VERIFY]))).toMatchObject({campaign:true,reviewAuthority:false,reviewSelfRoute:false,bindCsvRoute:false});
  expect(consentEffectiveAccess(sources(all,[P.PEOPLE_VIEW]))).toMatchObject({campaign:false,campaignAudit:false,reviewAuthority:false,approveTemplate:true,recordDecision:true});
 });
});
