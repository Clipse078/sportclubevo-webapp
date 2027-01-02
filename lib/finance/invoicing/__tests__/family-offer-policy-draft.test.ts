import {describe,it,expect} from "vitest";
import {buildFamilyOfferSteps,initialFamilyOfferControls,parseFamilyOfferDraft} from "../family-offer-policy-draft";
import {quoteHouseholdOffers} from "../household-offers";

const charge=[
  {key:"member:a",role:"discount" as const,duesMinor:40000,excludedMinor:3000},
  {key:"member:b",role:"discount" as const,duesMinor:35000,excludedMinor:0},
  {key:"member:c",role:"discount" as const,duesMinor:25000,excludedMinor:0},
];
const input={season:"2026-27",expectedTariffUpdatedAt:"2027-01-01T00:00:00.000Z",
  members:charge.map(({key,role})=>({key,role,tariff:"Junior"})),controls:initialFamilyOfferControls};
const compare={...initialFamilyOfferControls,percentEnabled:true,fixedEnabled:true,capEnabled:true};
describe("CW01 staff draft policy",()=>{
  it("starts with no discount, no payer or persisted policy",()=>{
    const draft=parseFamilyOfferDraft(input);
    expect(draft.proposedPolicy.steps).toEqual([]);
    expect(draft.proposedPolicy.revision).toBe("draft-v1:"+input.expectedTariffUpdatedAt);
    expect(draft.groups).toEqual([{key:"combined",memberKeys:charge.map(c=>c.key)}]);
    expect(JSON.stringify(draft)).not.toContain("payer");
  });
  it("chooses the better sibling alternative and stacks the cap exactly once",()=>{
    const steps=buildFamilyOfferSteps(compare);
    expect(steps.map(s=>s.id)).toEqual(["sibling","cap"]);
    const quote=quoteHouseholdOffers(charge,steps);
    expect(quote.applied[0].selectedOfferId).toBe("sibling-percent");
    expect(quote.applied[0].amountMinor).toBe(17000);
    expect(quote.applied[1].amountMinor).toBe(3000);
    expect(quote.totalMinor).toBe(83000);
    expect(quote.excludedMinor).toBe(3000);
  });
  it("only stacks the fixed amount after an explicit additional selection and honors cap order",()=>{
    const steps=buildFamilyOfferSteps({...compare,fixedMode:"additional"});
    expect(steps.map(s=>s.id)).toEqual(["sibling","additional-fixed","cap"]);
    expect(quoteHouseholdOffers(charge,steps).totalMinor).toBe(74000);
    expect(buildFamilyOfferSteps({...compare,capOrder:"before"}).map(s=>s.id)).toEqual(["cap","sibling"]);
    expect(quoteHouseholdOffers(charge,buildFamilyOfferSteps({...compare,capChf:"0"})).totalMinor).toBe(3000);
  });
  it("constructs disjoint split labels without re-pricing, decimal cents are exact",()=>{
    const draft=parseFamilyOfferDraft({...input,controls:{...compare,grouping:"separate",fixedChf:"61,25"}});
    expect(draft.groups.map(g=>g.memberKeys)).toEqual(charge.map(c=>[c.key]));
    expect(draft.proposedPolicy.steps[0].alternatives[1]).toEqual({id:"sibling-fixed",kind:"ranked",tiers:[{fromRank:2,kind:"fixed",amountMinor:6125}]});
  });
  it("rejects malformed, over-limit, ambiguous and extra authority fields before quotation",()=>{
    for(const bad of [
      {...input,tenantId:"other"},{...input,payerId:"person"},{...input,expectedTariffUpdatedAt:"invalid"},
      {...input,members:[input.members[0],input.members[0]]},{...input,members:[{...input.members[0],role:"owner"}]},
      {...input,controls:{...compare,secondPercent:"101"}},{...input,controls:{...compare,capChf:"-1"}},
      {...input,controls:{...compare,fixedChf:"1.001"}},{...input,controls:{...compare,credit:true}},
      {...input,controls:{...compare,fixedMode:"automatic"}},{...input,controls:{...compare,secondPercent:""}},
    ])expect(()=>parseFamilyOfferDraft(bad)).toThrow();
  });
});
