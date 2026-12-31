import {describe,it,expect} from "vitest";
import {previewCrossYearSeasonFunding,commonFundingTeamSeasons,orderedFundingYears,type CrossYearFundingContext,type CrossYearFundingDraft} from "../budget/cross-year-season-funding-preview";
const first={year:{yearId:"y26",baselineId:"b26",name:"2026",currency:"CHF",from:"2026-01-01",through:"2026-12-31"},context:{kind:"ready",baselineId:"b26",financeYearName:"2026",currency:"CHF",teams:[{id:"team-season",name:"Team",teamId:"team",seasonId:"season",seasonName:"2026/27",from:"2026-08-01",through:"2026-12-31",primaryOrgUnit:{id:"org",name:"Dept"},state:"ELIGIBLE",annualShareMinor:10000}],lines:[{id:"line26",name:"Material",amountMinor:20000}]}} satisfies CrossYearFundingContext;
const second={year:{yearId:"y27",baselineId:"b27",name:"2027",currency:"CHF",from:"2027-01-01",through:"2027-12-31"},context:{kind:"ready",baselineId:"b27",financeYearName:"2027",currency:"CHF",teams:[{...first.context.teams[0],from:"2027-01-01",through:"2027-06-30",annualShareMinor:12000}],lines:[{id:"line27",name:"Material",amountMinor:20000}]}} satisfies CrossYearFundingContext;
const draft26={yearId:"y26",teamSeasonId:"team-season",budgetLineId:"line26",amountMinor:9000,from:"2026-08-01",through:"2026-12-31"};
const draft27={yearId:"y27",teamSeasonId:"team-season",budgetLineId:"line27",amountMinor:11000,from:"2027-01-01",through:"2027-06-30"};
const drafts:CrossYearFundingDraft[]=[draft26,draft27];
describe("same canonical season across explicit approved annual baselines",()=>{
  it("validates each annual team/account cap and shows only the non-binding proposed total",()=>{
    expect(previewCrossYearSeasonFunding([second,first],"team-season",drafts)).toEqual({kind:"valid",totalMinor:20000,currency:"CHF",needsAnnualShareReview:false,hasGap:false});
    expect(previewCrossYearSeasonFunding([first,second],"team-season",[{...draft26,amountMinor:11000},{...draft27,amountMinor:1000}])).toEqual({kind:"invalid",reason:"YEAR_CAP"});
    expect(previewCrossYearSeasonFunding([first,second],"team-season",[draft26,{...draft27,budgetLineId:"line26"}])).toEqual({kind:"invalid",reason:"YEAR_CAP"});
  });
  it("flags missing share and uncovered dates, never borrowing funding from another annual baseline",()=>{
    const noShare={...second,context:{...second.context,teams:[{...second.context.teams[0],annualShareMinor:null}]}};
    expect(previewCrossYearSeasonFunding([first,noShare],"team-season",[draft26,{...draft27,from:"2027-02-01"}])).toEqual({kind:"valid",totalMinor:20000,currency:"CHF",needsAnnualShareReview:true,hasGap:true});
  });
  it("rejects same-year, overlapping, foreign team/context and currency mismatch",()=>{
    expect(orderedFundingYears([first.year,{...second.year,from:"2026-12-31"}])).toBeNull();
    expect(orderedFundingYears([first.year,first.year])).toBeNull();
    expect(previewCrossYearSeasonFunding([first,{...second,context:{...second.context,currency:"EUR"}}],"team-season",drafts)).toEqual({kind:"invalid",reason:"CURRENCY"});
    const other={...second,context:{...second.context,teams:[{...second.context.teams[0],primaryOrgUnit:{id:"different",name:"Dept"}}]}};
    expect(commonFundingTeamSeasons([first,other])).toEqual([]);
    expect(previewCrossYearSeasonFunding([first,other],"team-season",drafts)).toEqual({kind:"invalid",reason:"TEAM"});
    expect(previewCrossYearSeasonFunding([first,second],"team-season",[draft26,draft26])).toEqual({kind:"invalid",reason:"SELECTION"});
  });
});
