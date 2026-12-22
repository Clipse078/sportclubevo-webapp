export const CONTACT_REVIEW_BATCH_SIZE=25;
export type ContactEligibility="IMPORT_ONLY"|"CSV_ROUTE_PENDING"|"ROUTE_READY"|"ROUTE_HELD"|"POLICY_UNAVAILABLE";
export type ContactBatchRow={id:string;group:string;review:boolean;eligibility:ContactEligibility};
export type ContactBatchResponse={ok:true;rows:ContactBatchRow[]}|{ok:false;reason:"DENIED"|"RETRY"};
export type ContactRunState="COMPLETE"|"PAUSED"|"FAILED"|"DENIED";

export function contactSelection(ids:readonly string[],limit:"25"|"100"|"250"|"all"){
 const unique=[...new Set(ids)];
 return limit==="all"?unique:unique.slice(0,Number(limit));
}

export function contactSummary(rows:readonly ContactBatchRow[]){
 return rows.reduce((stats,row)=>{
  if(row.review)stats.exceptions++;
  else if(row.eligibility==="CSV_ROUTE_PENDING")stats.open++;
  else stats.available++;
  if(row.eligibility==="IMPORT_ONLY")stats.importOnly++;
  if(row.eligibility==="ROUTE_READY")stats.routeReady++;
  if(row.eligibility==="ROUTE_HELD")stats.routeHeld++;
  if(row.eligibility==="POLICY_UNAVAILABLE")stats.policyUnavailable++;
  return stats;
 },{available:0,exceptions:0,open:0,importOnly:0,routeReady:0,routeHeld:0,policyUnavailable:0});
}

/** Sequential, bounded and resumable work. An incomplete/mismatched response never counts as processed. */
export async function runContactReview(
 selection:readonly string[],completed:readonly ContactBatchRow[],
 execute:(ids:string[])=>Promise<ContactBatchResponse>,
 onProgress:(rows:ContactBatchRow[])=>void,stop:()=>boolean
):Promise<ContactRunState>{
 const selected=[...new Set(selection)],allowed=new Set(selected);
 const done=new Map(completed.filter(r=>allowed.has(r.id)).map(r=>[r.id,r]));
 const remaining=selected.filter(id=>!done.has(id));
 for(let i=0;i<remaining.length;i+=CONTACT_REVIEW_BATCH_SIZE){
  if(stop())return "PAUSED";
  const batch=remaining.slice(i,i+CONTACT_REVIEW_BATCH_SIZE);
  let result:ContactBatchResponse;
  try{result=await execute(batch)}catch{return "FAILED"}
  if(!result.ok)return result.reason==="DENIED"?"DENIED":"FAILED";
  const expected=new Set(batch);
  if(result.rows.length!==batch.length||new Set(result.rows.map(r=>r.id)).size!==batch.length||result.rows.some(r=>!expected.has(r.id)))return "FAILED";
  for(const row of result.rows)done.set(row.id,row);
  onProgress([...done.values()]);
 }
 return "COMPLETE";
}
