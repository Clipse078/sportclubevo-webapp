import { beforeEach, describe, expect, it, vi } from "vitest";
import type { EffectiveRecipientResolutionResult } from "@/lib/communication/platform/recipient-resolution/types";

const m=vi.hoisted(()=>({resolve:vi.fn(),scope:vi.fn(),people:vi.fn(),labels:vi.fn()}));
vi.mock("@/lib/communication/platform/recipient-resolution/resolve-recipients",()=>({resolveCommunicationRecipients:m.resolve}));
vi.mock("@/lib/communication/platform/recipient-resolution/sender-communication-scope",()=>({resolveSenderCommunicationScope:m.scope}));
vi.mock("@/lib/db/prisma",()=>({prisma:{person:{findMany:m.people}}}));
vi.mock("@/lib/communication/audience/communication-audience-search-service",()=>({loadCommunicationAudienceLabels:m.labels}));

import { previewCommunicationAudience } from "../communication-audience-preview-service";

const input = {
  tenantId:"club", senderUserId:"sender",
  audience:{composition:"UNION" as const,components:[{explicit:{includePersonIds:["allowed","external-to-scope"]}}]},
  context:{kind:"DIRECT" as const,tenantId:"club"},
  category:"CLUB_OPERATIONAL" as const,includeRecipientDetail:true,
};
const resolution: Partial<EffectiveRecipientResolutionResult> = {
  candidatePersonIds:["allowed","blocked-preference","external-to-scope"],
  effectiveRecipientPersonIds:["allowed"],
  excludedRecipients:[
    {personId:"blocked-preference",reasonCodes:["PREFERENCE_BLOCKED"]},
    {personId:"external-to-scope",reasonCodes:["OUTSIDE_SENDER_SCOPE"]},
  ],
  guardianExpansions:[
    {sourcePersonId:"allowed",guardianPersonId:"guardian",policyReason:"GUARDIAN"},
    {sourcePersonId:"external-to-scope",guardianPersonId:"foreign-guardian",policyReason:"GUARDIAN"},
  ],
  summary:{candidateCount:3,excludedCount:2,effectiveCount:1},
};
function live(ids:string[], limited:boolean) {
  return {scope:{tenantId:"club",senderUserId:"sender",allowedSubjectPersonIds:new Set(ids)},previewScopeLimited:limited};
}
beforeEach(()=>{
  vi.resetAllMocks();
  m.resolve.mockResolvedValue({...resolution,metadata:{senderScopeLimitedPreview:true}});
  m.scope.mockResolvedValue(live(["allowed","blocked-preference"],true));
  m.people.mockResolvedValue([{id:"allowed",displayName:"Fiktive Person"}]);
  m.labels.mockResolvedValue({orgUnits:{},teams:{},roles:{},targetGroups:{},persons:{allowed:"Fiktive Person","external-to-scope":"Privater Name"}});
});
describe("audience preview privacy projection",()=>{
  it("restricted scope never hydrates arbitrary target labels or leaks out-of-scope existence through counts",async()=>{
    const result=await previewCommunicationAudience(input);
    expect(result).toMatchObject({
      candidates:2,excluded:1,effective:1,guardianDeliveryCount:1,
      recipients:[{personId:"allowed",displayName:"Fiktive Person"}],
      audienceSummary:"Auswahl innerhalb deiner Berechtigungen.",
    });
    expect(m.labels).not.toHaveBeenCalled();
    expect(m.people).toHaveBeenCalledWith(expect.objectContaining({
      where:{tenantId:"club",id:{in:["allowed"]},isActive:true},
    }));
    expect(JSON.stringify(result)).not.toContain("external-to-scope");
  });
  it("filters counts, guardians and names if live scope shrinks while resolving",async()=>{
    m.scope.mockResolvedValue(live([],true));
    const result=await previewCommunicationAudience(input);
    expect(result).toMatchObject({candidates:0,effective:0,excluded:0,recipients:[],guardianDeliveryCount:null});
    expect(m.people).not.toHaveBeenCalled();
    expect(m.labels).not.toHaveBeenCalled();
  });
  it("never projects a previously out-of-scope person if membership expands during resolution",async()=>{
    m.scope.mockResolvedValue(live(["allowed","blocked-preference","external-to-scope"],false));
    const result=await previewCommunicationAudience(input);
    expect(result).toMatchObject({candidates:2,effective:1,excluded:1});
    expect(m.labels).not.toHaveBeenCalled();
  });
  it("mask unknown ids in full-club summary and omit missing person rows",async()=>{
    m.resolve.mockResolvedValue({...resolution,metadata:{senderScopeLimitedPreview:false}});
    m.scope.mockResolvedValue(live(["allowed","blocked-preference"],false));
    m.people.mockResolvedValue([]);
    m.labels.mockResolvedValue({orgUnits:{},teams:{},roles:{},targetGroups:{},persons:{allowed:"Fiktive Person"}});
    const result=await previewCommunicationAudience(input);
    expect(m.labels).toHaveBeenCalledWith(expect.objectContaining({personIds:["allowed"]}));
    expect(result.audienceSummary).toContain("Nicht mehr verfügbar");
    expect(result.audienceSummary).not.toContain("external-to-scope");
    expect(result.recipients).toEqual([]);
  });
});
