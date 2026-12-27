import { beforeEach, describe, expect, it, vi } from "vitest";
import { loadCampaignSponsorOptions, validSponsorPreselection } from "../campaign-sponsor-options";

const mocks=vi.hoisted(()=>({auth:vi.fn(),findMany:vi.fn()}));
vi.mock("@/lib/sponsoring/sponsor-authorization",()=>({resolveSponsorAudienceAuthorization:mocks.auth}));
vi.mock("@/lib/db/prisma",()=>({prisma:{sponsorOrganisation:{findMany:mocks.findMany}}}));
const scope={tenantId:"fictional-tenant",tenantKey:"fictional",userId:"fictional-user"};
const allowed={canSelectSponsorAudience:true};
const forbidden={canSelectSponsorAudience:false};
const org={id:"s",name:"Fiktiv",categoryId:null,contacts:[{id:"c",firstName:"Fiktiv",lastName:"Test",isPrimary:true,email:"not-exported@example.invalid",personId:"not-exported"}]};

describe("sponsor audience option boundary",()=>{
  beforeEach(()=>{vi.resetAllMocks();mocks.auth.mockResolvedValue(allowed);mocks.findMany.mockResolvedValue([org]);});
  it("does not query the sponsor domain for a denied actor",async()=>{
    mocks.auth.mockResolvedValue(forbidden);
    expect(await loadCampaignSponsorOptions(scope)).toEqual({canPlanSponsorCampaign:false,organisations:[]});
    expect(mocks.findMany).not.toHaveBeenCalled();
  });
  it("drops results after a concurrent revocation",async()=>{
    mocks.auth.mockResolvedValueOnce(allowed).mockResolvedValueOnce(forbidden);
    expect(await loadCampaignSponsorOptions(scope)).toEqual({canPlanSponsorCampaign:false,organisations:[]});
    expect(mocks.findMany).toHaveBeenCalledTimes(1);
  });
  it("scopes active nested contacts and outputs only audience-selection fields",async()=>{
    const options=await loadCampaignSponsorOptions(scope,["s"]);
    expect(mocks.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where:{tenantId:scope.tenantId,status:"ACTIVE",id:{in:["s"]}},
      select:expect.objectContaining({contacts:expect.objectContaining({
        where:{tenantId:scope.tenantId,isActive:true},
        select:{id:true,firstName:true,lastName:true,isPrimary:true},
      })}),
    }));
    expect(options).toEqual({canPlanSponsorCampaign:true,organisations:[{id:"s",name:"Fiktiv",categoryId:null,contacts:[{id:"c",displayName:"Fiktiv Test",isPrimary:true}]}]});
    expect(validSponsorPreselection(options,["s"],["c"])).toBe(true);
    expect(validSponsorPreselection(options,["s"],["foreign"])).toBe(false);
    expect(validSponsorPreselection(options,["foreign"],["c"])).toBe(false);
    expect(validSponsorPreselection(options,[],["c"])).toBe(false);
  });
  it("does not equate empty data with missing rights",async()=>{
    mocks.findMany.mockResolvedValue([]);
    expect(await loadCampaignSponsorOptions(scope)).toEqual({canPlanSponsorCampaign:true,organisations:[]});
  });
});
