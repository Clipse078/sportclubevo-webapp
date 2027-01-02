import type { FamilyOfferStaffReview } from "./household-offer-review-service";
import type { FamilyOffer, FamilyOfferStep } from "./household-offers";

export type FamilyOfferControls = {
  percentEnabled: boolean;
  secondPercent: string;
  laterPercent: string;
  fixedEnabled: boolean;
  fixedChf: string;
  fixedMode: "alternative" | "additional";
  capEnabled: boolean;
  capChf: string;
  capOrder: "before" | "after";
  grouping: "combined" | "separate";
};

export const initialFamilyOfferControls: FamilyOfferControls = {
  percentEnabled:false, secondPercent:"20", laterPercent:"40",
  fixedEnabled:false, fixedChf:"60", fixedMode:"alternative",
  capEnabled:false, capChf:"800", capOrder:"after", grouping:"combined",
};

const invalid=()=>new Error("Familienangebot: Auswahl oder Rabattwerte prüfen.");
function record(value:unknown,keys:readonly string[]): asserts value is Record<string,unknown> {
  if(!value||typeof value!=="object"||Array.isArray(value)||
    Object.keys(value).length!==keys.length||!keys.every(key=>Object.hasOwn(value,key))) throw invalid();
}
function text(value:unknown,max:number): value is string {
  return typeof value==="string"&&value.length>0&&value.length<=max&&value.trim()===value&&!/[\u0000-\u001f\u007f]/.test(value);
}
function percent(value:unknown){
  if(typeof value!=="string"||!/^\d{1,3}$/.test(value)||Number(value)>100)throw invalid();
  return Number(value);
}
function francs(value:unknown) {
  if(typeof value!=="string"||!/^\d{1,6}(?:[.,]\d{1,2})?$/.test(value))throw invalid();
  const [whole,fraction=""]=value.replace(",",".").split(".");
  return Number(whole)*100+Number(fraction.padEnd(2,"0"));
}

/** Client and server derive the same unsaved proposal from bounded controls.
 * No caller-provided policy IDs, credit grants, monetary totals, payer IDs or
 * persisted policy claims are accepted. Every enabled offer is explicit. */
export function buildFamilyOfferSteps(input:unknown):FamilyOfferStep[] {
  record(input,Object.keys(initialFamilyOfferControls));
  const {percentEnabled,secondPercent,laterPercent,fixedEnabled,fixedChf,fixedMode,capEnabled,capChf,capOrder,grouping}=input;
  if(typeof percentEnabled!=="boolean"||typeof fixedEnabled!=="boolean"||typeof capEnabled!=="boolean"||
    (fixedMode!=="alternative"&&fixedMode!=="additional")||(capOrder!=="before"&&capOrder!=="after")||
    (grouping!=="combined"&&grouping!=="separate")||
    ![secondPercent,laterPercent,fixedChf,capChf].every(value=>typeof value==="string"&&value.length<=12))throw invalid();
  const steps:FamilyOfferStep[]=[];
  const sibling:FamilyOffer[]=[];
  if(percentEnabled)sibling.push({id:"sibling-percent",kind:"ranked",tiers:[
    {fromRank:2,kind:"percent",percent:percent(secondPercent)},
    {fromRank:3,kind:"percent",percent:percent(laterPercent)},
  ]});
  if(fixedEnabled){
    const fixed:FamilyOffer={id:"sibling-fixed",kind:"ranked",tiers:[{fromRank:2,kind:"fixed",amountMinor:francs(fixedChf)}]};
    if(fixedMode==="alternative")sibling.push(fixed);
    else{
      if(sibling.length)steps.push({id:"sibling",alternatives:[...sibling]});
      sibling.splice(0);
      steps.push({id:"additional-fixed",alternatives:[fixed]});
    }
  }
  if(sibling.length)steps.push({id:"sibling",alternatives:sibling});
  if(capEnabled){
    const cap:FamilyOfferStep={id:"cap",alternatives:[{id:"family-cap",kind:"cap",amountMinor:francs(capChf)}]};
    if(capOrder==="before")steps.unshift(cap);else steps.push(cap);
  }
  return steps;
}

export type FamilyOfferDraftInput = {
  season:string;
  expectedTariffUpdatedAt:string;
  members:FamilyOfferStaffReview["selection"]["members"];
  controls:FamilyOfferControls;
};

/** Only the exact active-tenant service can use this proposal. The browser
 * cannot dictate its financial outcome, identity, payer authority or revision. */
export function parseFamilyOfferDraft(input:unknown):FamilyOfferStaffReview {
  record(input,["season","expectedTariffUpdatedAt","members","controls"]);
  const {season,expectedTariffUpdatedAt,members,controls}=input;
  if(!text(season,30)||typeof expectedTariffUpdatedAt!=="string"||expectedTariffUpdatedAt.length!==24||
    !Number.isFinite(Date.parse(expectedTariffUpdatedAt))||new Date(expectedTariffUpdatedAt).toISOString()!==expectedTariffUpdatedAt||
    !Array.isArray(members)||members.length<1||members.length>10)throw invalid();
  const selection=members.map<FamilyOfferStaffReview["selection"]["members"][number]>(member=>{
    record(member,["key","tariff","role"]);
    const {key,tariff,role}=member;
    if(!text(key,100)||!/^member:[\w-]+$/.test(key)||!text(tariff,160)||
      (role!=="normal"&&role!=="count"&&role!=="discount"))throw invalid();
    return {key,tariff,role};
  });
  if(new Set(selection.map(member=>member.key)).size!==selection.length)throw invalid();
  const steps=buildFamilyOfferSteps(controls);
  // buildFamilyOfferSteps just validated the complete control record.
  const grouping=(controls as FamilyOfferControls).grouping;
  return {
    selection:{season,members:selection},
    expectedTariffUpdatedAt,
    proposedPolicy:{season,revision:"draft-v1:"+expectedTariffUpdatedAt,steps},
    groups:grouping==="combined"
      ? [{key:"combined",memberKeys:selection.map(member=>member.key)}]
      : selection.map((member,i)=>({key:"group-"+(i+1),memberKeys:[member.key]})),
  };
}

export const familyOfferLabel:Record<string,string>={
  "sibling-percent":"Geschwisterrabatt (%)",
  "sibling-fixed":"Geschwisterrabatt (CHF)",
  "family-cap":"Familienobergrenze",
};

/** Store only validated tenant settings. Inactive controls are canonical
 * defaults, not hidden text; invoice splitting is merely a rehearsal default.
 * Re-derive steps every time; no client totals or arbitrary policy keys. */
export function canonicalFamilyOfferControls(input: unknown): FamilyOfferControls {
  buildFamilyOfferSteps(input);
  const value = input as FamilyOfferControls;
  return {
    percentEnabled:value.percentEnabled,
    secondPercent:value.percentEnabled?String(percent(value.secondPercent)):initialFamilyOfferControls.secondPercent,
    laterPercent:value.percentEnabled?String(percent(value.laterPercent)):initialFamilyOfferControls.laterPercent,
    fixedEnabled:value.fixedEnabled,
    fixedChf:value.fixedEnabled?(francs(value.fixedChf)/100).toFixed(2):initialFamilyOfferControls.fixedChf,
    fixedMode:value.fixedEnabled&&value.percentEnabled?value.fixedMode:initialFamilyOfferControls.fixedMode,
    capEnabled:value.capEnabled,
    capChf:value.capEnabled?(francs(value.capChf)/100).toFixed(2):initialFamilyOfferControls.capChf,
    capOrder:value.capEnabled?value.capOrder:initialFamilyOfferControls.capOrder,
    grouping:value.grouping,
  };
}

export type SaveFamilyOfferPolicyInput = {
  season:string;
  expectedTariffUpdatedAt:string;
  expectedRevision:number;
  controls:FamilyOfferControls;
};

export function parseFamilyOfferPolicySave(input:unknown):SaveFamilyOfferPolicyInput {
  record(input,["season","expectedTariffUpdatedAt","expectedRevision","controls"]);
  const {season,expectedTariffUpdatedAt,expectedRevision,controls}=input;
  if(!text(season,30)||typeof expectedTariffUpdatedAt!=="string"||expectedTariffUpdatedAt.length!==24||
     !Number.isFinite(Date.parse(expectedTariffUpdatedAt))||new Date(expectedTariffUpdatedAt).toISOString()!==expectedTariffUpdatedAt||
     typeof expectedRevision!=="number"||!Number.isInteger(expectedRevision)||expectedRevision<0||expectedRevision>=2147483647)throw invalid();
  return {season,expectedTariffUpdatedAt,expectedRevision,controls:canonicalFamilyOfferControls(controls)};
}
