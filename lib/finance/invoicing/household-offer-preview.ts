import type { Contact } from "./model";
import { applicable, catalog, quote, type Tariff } from "./pricing";
import { quoteHouseholdOffers, type FamilyCharge, type FamilyOfferStep } from "./household-offers";

/**
 * Internal finance rehearsal only. Callers must load current member contacts
 * and a tenant's versioned policy through live finance and membership gates.
 * This function neither reads records nor grants a payer access. In particular,
 * a relationship is not a payer assignment. Never send this household-wide
 * comparison to a family account, persist it, or use it to issue an invoice.
 */
export type FamilyOfferPreviewInput = {
  season: string;
  members: readonly { key: string; tariff: string; role: FamilyCharge["role"] }[];
};
export type FamilyOfferPreviewPolicy = {
  season: string;
  revision: string;
  steps: readonly FamilyOfferStep[];
};

const MAX_MEMBERS = 10;
const invalid = () => new Error("Familienangebot: Mitglied, Tarif oder Saison prüfen.");

function validKey(key:string) {
  return typeof key === "string" && /^member:[\w-]+$/.test(key) && key.length <= 100;
}
function validVersion(value:string, max:number) {
  return typeof value === "string" && value.length > 0 && value.length <= max && value.trim() === value;
}

/** Use canonical tariff eligibility and quote validation, but retain the base
 * contribution and additions separately before applying household offers.
 * The legacy calculateFamily and its issued-invoice snapshot are untouched. */
export function previewFamilyOfferContributions(
  input: FamilyOfferPreviewInput,
  people: readonly Contact[],
  rules: readonly Tariff[],
  policy: FamilyOfferPreviewPolicy,
) {
  if (!validVersion(input.season,30) || policy.season !== input.season ||
      !validVersion(policy.revision,100) || !input.members.length || input.members.length>MAX_MEMBERS ||
      new Set(input.members.map(m=>m.key)).size!==input.members.length ||
      input.members.some(m=>!validKey(m.key))) throw invalid();
  // Until real credit grants and atomic redemption exist, do not connect the
  // calculator's simulated credit support to any finance quotation path.
  if (policy.steps.some(s=>s.alternatives.some(o=>o.kind==="credit"))) {
    throw new Error("Familienangebot: Guthaben benötigen eine separat geprüfte Freigabe.");
  }
  const tariffs = catalog.parse([...rules]);
  const selectedKeys=new Set(input.members.map(m=>m.key));
  const byKey=new Map<string,Contact>();
  for (const person of people) {
    if (!selectedKeys.has(person.key)) continue;
    if (byKey.has(person.key)) throw invalid();
    byKey.set(person.key,person);
  }
  const details = input.members.map(member=>{
    const person=byKey.get(member.key);
    const base=tariffs.find(t=>t.name===member.tariff);
    if (!person || !base || base.kind==="Zusatz" || (base.cycle??"Saison")!=="Saison") throw invalid();
    const matches=applicable(person,tariffs);
    if (!matches.some(t=>t.name===base.name)) throw invalid();
    const additions=matches.filter(t=>t.kind==="Zusatz");
    const exempt=matches.filter(t=>t.kind==="Befreit");
    if (exempt.length) {
      // A zero-dues rank participant is explicit. Ambiguous exemption or paid
      // add-ons accompanying an exemption stay held for finance review.
      if (base.kind!=="Befreit" || exempt.length!==1 || additions.length ||
          (person.age==null&&(base.min!==null||base.max!==null))) throw invalid();
    } else {
      if (base.kind==="Befreit") throw invalid();
      const priced=quote(person,
        {batch:"Familienangebot",title:"Mitgliederbeitrag",service:input.season,amountMinor:1,rate:"none",dueOn:"2099-01-01"},
        {automatic:true,extras:[]},[base,...additions],false);
      if (priced.error) throw invalid();
    }
    // Also guard non-season additions on an exempt member and keep all
    // explicit additions out of rank, cap and discount calculations.
    if (additions.some(t=>(t.cycle??"Saison")!=="Saison")) throw invalid();
    const excluded=additions.map(t=>({tariff:t.name,amountMinor:t.amountMinor}));
    return {charge:{key:member.key,role:member.role,duesMinor:base.amountMinor,
      excludedMinor:excluded.reduce((sum,t)=>sum+t.amountMinor,0)},name:person.name,tariff:base.name,excluded};
  });
  const amounts=quoteHouseholdOffers(details.map(d=>d.charge),policy.steps);
  const labels=new Map(details.map(d=>[d.charge.key,d]));
  return {
    ...amounts, season:input.season, policyRevision:policy.revision,
    rows:amounts.rows.map(row=>{
      const d=labels.get(row.key)!;
      return {...row,name:d.name,tariff:d.tariff,excluded:d.excluded};
    }),
  };
}
export type FamilyOfferContributionPreview = ReturnType<typeof previewFamilyOfferContributions>;

export { partitionFamilyOfferPreview } from "./family-offer-groups";
