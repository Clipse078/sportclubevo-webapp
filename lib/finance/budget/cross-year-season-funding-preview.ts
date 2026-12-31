import {isoDate,previewSeasonFunding,type SeasonFundingDraft,type SeasonFundingPlanningContext,type SeasonFundingTeam} from "./season-funding-preview";
export type ApprovedFundingYear={yearId:string;baselineId:string;name:string;currency:string;from:string;through:string};
export type CrossYearFundingContext={year:ApprovedFundingYear;context:Extract<SeasonFundingPlanningContext,{kind:"ready"}>};
export type CrossYearFundingSelection={yearId:string;baselineId:string};
export type CrossYearFundingDraft=SeasonFundingDraft&{yearId:string};
export type CrossYearFundingLoad=
  |{kind:"unavailable";reason:"SELECTION"|"BASELINE"|"YEAR"|"PLAN"|"LIMIT"|"CURRENCY"|"OVERLAP"}
  |{kind:"ready";years:[CrossYearFundingContext,CrossYearFundingContext]};
export type CrossYearFundingPreview=
  |{kind:"invalid";reason:"SELECTION"|"TEAM"|"CURRENCY"|"OVERLAP"|"YEAR_CAP"|"AMOUNT"}
  |{kind:"valid";totalMinor:number;currency:string;needsAnnualShareReview:boolean;hasGap:boolean};
export function orderedFundingYears(years:readonly ApprovedFundingYear[]){
  if(years.length!==2||years[0].yearId===years[1].yearId||years[0].baselineId===years[1].baselineId||years.some(y=>!isoDate(y.from)||!isoDate(y.through)||y.from>y.through))return null;
  const sorted=[...years].sort((a,b)=>a.from.localeCompare(b.from));
  return sorted[0].through>=sorted[1].from?null:sorted as [ApprovedFundingYear,ApprovedFundingYear];
}
export function commonFundingTeamSeasons(years:readonly CrossYearFundingContext[]):SeasonFundingTeam[]{
  if(years.length!==2)return [];
  const second=new Map(years[1].context.teams.map(t=>[t.id,t]));
  return years[0].context.teams.filter(t=>{
    const next=second.get(t.id);
    return t.state==="ELIGIBLE"&&next?.state==="ELIGIBLE"&&t.teamId===next.teamId&&t.seasonId===next.seasonId&&Boolean(t.primaryOrgUnit&&next.primaryOrgUnit&&t.primaryOrgUnit.id===next.primaryOrgUnit.id);
  });
}
/** Explicit two-year planning scenario, never a persisted allocation/spending entitlement. */
export function previewCrossYearSeasonFunding(years:readonly CrossYearFundingContext[],teamSeasonId:string,drafts:readonly CrossYearFundingDraft[]):CrossYearFundingPreview{
  if(years.length!==2||drafts.length!==2||new Set(drafts.map(d=>d.yearId)).size!==2)return {kind:"invalid",reason:"SELECTION"};
  const ordered=orderedFundingYears(years.map(y=>y.year));
  if(!ordered)return {kind:"invalid",reason:"OVERLAP"};
  if(new Set(years.map(y=>y.context.currency)).size!==1||years.some(y=>y.year.currency!==y.context.currency||y.year.baselineId!==y.context.baselineId))return {kind:"invalid",reason:"CURRENCY"};
  if(!commonFundingTeamSeasons(years).some(t=>t.id===teamSeasonId)||drafts.some(d=>d.teamSeasonId!==teamSeasonId))return {kind:"invalid",reason:"TEAM"};
  let totalMinor=0,needsAnnualShareReview=false;
  const orderedDrafts:CrossYearFundingDraft[]=[];
  for(const year of ordered){
    const ctx=years.find(y=>y.year.yearId===year.yearId),draft=drafts.find(d=>d.yearId===year.yearId);
    if(!ctx||!draft)return {kind:"invalid",reason:"SELECTION"};
    if(draft.from<year.from||draft.through>year.through)return {kind:"invalid",reason:"YEAR_CAP"};
    const p=previewSeasonFunding(ctx.context,[draft]);
    if(p.kind!=="valid")return {kind:"invalid",reason:"YEAR_CAP"};
    totalMinor+=p.totalMinor;needsAnnualShareReview||=p.needsAnnualShareReview;
    if(!Number.isSafeInteger(totalMinor))return {kind:"invalid",reason:"AMOUNT"};
    orderedDrafts.push(draft);
  }
  if(orderedDrafts[0].through>=orderedDrafts[1].from)return {kind:"invalid",reason:"OVERLAP"};
  const nextDay=new Date(orderedDrafts[0].through+"T00:00:00Z");nextDay.setUTCDate(nextDay.getUTCDate()+1);
  return {kind:"valid",totalMinor,currency:ordered[0].currency,needsAnnualShareReview,hasGap:nextDay.toISOString().slice(0,10)!==orderedDrafts[1].from};
}
