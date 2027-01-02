import type { FamilyOfferContributionPreview } from "./household-offer-preview";

const MAX_MEMBERS = 10;
const MAX_INVOICE_LINES = 5;
const MAX_INVOICE_MINOR = 99_999_999;
const invalid = () => new Error("Familienangebot: Aufteilung prüfen.");

/**
 * Internal proposed invoice groups, NOT a payer grant or a public projection.
 * The caller supplies a complete non-overlapping set of selected member keys,
 * after establishing each actual payer separately. The group key is an
 * opaque draft label, never a person or authority. Do not infer it from an
 * address, name, guardian relationship, or browser-provided recipient.
 * Grouping does not recalculate the household offer or reveal other groups'
 * offer comparisons. One group can form one single consolidated invoice.
 */
export function partitionFamilyOfferPreview(
  preview: FamilyOfferContributionPreview,
  groups: readonly { key:string; memberKeys:readonly string[] }[],
) {
  const rows=new Map(preview.rows.map(r=>[r.key,r]));
  const seen=new Set<string>();
  if (rows.size!==preview.rows.length || !groups.length || groups.length>MAX_MEMBERS ||
      new Set(groups.map(g=>g.key)).size!==groups.length) throw invalid();
  const result=groups.map(g=>{
    if (typeof g.key!=="string" || !g.key || g.key.length>100 || g.key.trim()!==g.key || !g.memberKeys.length || g.memberKeys.length>MAX_MEMBERS) throw invalid();
    for(const key of g.memberKeys) {
      if (!rows.has(key) || seen.has(key)) throw invalid();
      seen.add(key);
    }
    // Preserve the canonical stable household rank even if groups or member
    // keys are rearranged. A zero-dues person still counts in the preview.
    const keys=new Set(g.memberKeys);
    const items=preview.rows.filter(row=>keys.has(row.key)).map(row=>({
      key:row.key,name:row.name,tariff:row.tariff,duesMinor:row.duesMinor,
      excludedMinor:row.excludedMinor,savingsMinor:row.duesMinor-row.remainingDuesMinor,
      totalMinor:row.totalMinor,
    }));
    const amountMinor=items.reduce((sum,row)=>sum+row.totalMinor,0);
    const positiveLineCount=items.filter(row=>row.totalMinor>0).length;
    // Preserve the current receipt limits; never silently split or discard.
    const blocked=positiveLineCount>MAX_INVOICE_LINES || amountMinor>MAX_INVOICE_MINOR;
    return {key:g.key,items,amountMinor,positiveLineCount,blocked};
  });
  if (seen.size!==rows.size || result.reduce((sum,g)=>sum+g.amountMinor,0)!==preview.totalMinor) throw invalid();
  return result;
}
