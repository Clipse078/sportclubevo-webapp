import { describe, expect, it } from "vitest";
import { previewSeasonFunding, isoDate, type SeasonFundingPlanningContext, type SeasonFundingDraft } from "../budget/season-funding-preview";
const context: Extract<SeasonFundingPlanningContext,{kind:"ready"}> = {
  kind:"ready", baselineId:"base",financeYearName:"2027",currency:"CHF", lines:[{id:"line",name:"Material",amountMinor:30000},{id:"other",name:"Equipment",amountMinor:60000}],
  teams:[
    {id:"first",name:"First",teamId:"same",seasonId:"a",seasonName:"2026/27",from:"2027-01-01",through:"2027-06-30",primaryOrgUnit:{id:"org",name:"Sport"},state:"ELIGIBLE",annualShareMinor:40000},
    {id:"second",name:"Second",teamId:"same",seasonId:"b",seasonName:"2027/28",from:"2027-07-01",through:"2027-12-31",primaryOrgUnit:{id:"org",name:"Sport"},state:"ELIGIBLE",annualShareMinor:40000},
    {id:"new",name:"New",teamId:"new-master",seasonId:"b",seasonName:"2027/28",from:"2027-07-01",through:"2027-12-31",primaryOrgUnit:{id:"org",name:"Sport"},state:"ELIGIBLE",annualShareMinor:null},
    {id:"inactive",name:"Inactive",teamId:"inactive",seasonId:"b",seasonName:"2027/28",from:"2027-07-01",through:"2027-12-31",primaryOrgUnit:{id:"org",name:"Sport"},state:"TEAM_INACTIVE",annualShareMinor:0},
    {id:"zero",name:"Zero",teamId:"zero",seasonId:"b",seasonName:"2027/28",from:"2027-07-01",through:"2027-12-31",primaryOrgUnit:{id:"org",name:"Sport"},state:"ELIGIBLE",annualShareMinor:0},
  ],
};
const first: SeasonFundingDraft = { teamSeasonId:"first",budgetLineId:"line",amountMinor:20000,from:"2027-01-01",through:"2027-06-30" };
const second: SeasonFundingDraft = { teamSeasonId:"second",budgetLineId:"other",amountMinor:20000,from:"2027-07-01",through:"2027-12-31" };
describe("Season funding, non-binding preview", () => {
 it("accepts explicit splits, uses integer amounts and distinguishes missing vs zero annual plan",()=>{
   expect(previewSeasonFunding(context,[first,second])).toEqual({kind:"valid",totalMinor:40000,needsAnnualShareReview:false});
   expect(previewSeasonFunding(context,[{...second,teamSeasonId:"new"}])).toEqual({kind:"valid",totalMinor:20000,needsAnnualShareReview:true});
   expect(previewSeasonFunding(context,[{...second,teamSeasonId:"zero"}])).toEqual({kind:"invalid",reason:"TEAM_CAP"});
 });
 it.each([
  [[first,first],"DUPLICATE"],
  [[first,{...second,budgetLineId:"line"}],"LINE_CAP"],
  [[first,{...second,amountMinor:20001}],"TEAM_CAP"],
  [[{...second,teamSeasonId:"inactive"}],"TEAM"],
  [[{...second,teamSeasonId:"guessed"}],"TEAM"],
  [[{...second,budgetLineId:"guessed"}],"LINE"],
  [[{...second,from:"2027-06-30"}],"PERIOD"],
  [[{...second,through:"2027-10-01",from:"2027-11-01"}],"PERIOD"],
  [[{...second,through:"2028-01-01"}],"PERIOD"],
  [[{...first,from:"2027-02-30"}],"PERIOD"],
  [[{...second,amountMinor:0}],"AMOUNT"],
  [[{...second,amountMinor:1.2}],"AMOUNT"],
  [[{...second,amountMinor:Infinity}],"AMOUNT"],
  [[],"LIMIT"],
 ] as const)("rejects invalid draft set %#", (drafts, reason)=>{
   expect(previewSeasonFunding(context,drafts)).toEqual({kind:"invalid",reason});
 });
 it("strictly validates actual calendar dates",()=>{
   expect(isoDate("2028-02-29")).toBe(true);
   expect(isoDate("2027-02-29")).toBe(false);
   expect(isoDate("2027-1-01")).toBe(false);
 });
});
