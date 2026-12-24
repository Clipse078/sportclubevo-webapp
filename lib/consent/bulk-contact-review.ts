export const CONTACT_REVIEW_BATCH_SIZE=25;
export type ContactEligibility="IMPORT_ONLY"|"CSV_ROUTE_PENDING"|"ROUTE_READY"|"ROUTE_HELD"|"POLICY_UNAVAILABLE";
export const CONTACT_HOLD_LABELS={
 POLICY_UNAVAILABLE:"Freigegebene Vorlage/Berechtigungsrichtlinie fehlt",
 AUTHORITY_REVIEW:"Berechtigung ungeklärt",
 AGE_UNKNOWN:"Geburtsdatum fehlt oder ist ungültig",
 SOURCE_CONFLICT:"Widersprüchliche CSV-Zuordnung",
 CONTACT_CONFLICT:"Widersprüchliche E-Mail- oder Kontaktzuordnung",
 CONTACT_MISSING:"Kein geeigneter Antwortkontakt vorhanden",
 EMAIL_MISSING:"E-Mail-Adresse fehlt",
 EMAIL_INVALID:"E-Mail-Adresse ungültig",
 EMAIL_CONFLICT:"Mehrdeutige E-Mail-Zuordnung",
 INACTIVE:"Antwortkontakt inaktiv",
 SELF_REVOKED:"Eigene Antwortzuordnung widerrufen",
 SELF_EXISTING:"Bestehende eigene Antwortzuordnung prüfen",
 SELF_EMAIL_MISMATCH:"CSV-E-Mail nicht im Personenprofil verknüpft",
 SELF_POLICY:"Eigene Antwort laut Richtlinie nicht zulässig",
 PARENT_POLICY:"Elternantwort laut Richtlinie nicht zulässig",
 PARENT_EXISTING:"Bestehende Elternverknüpfung passt nicht zur Antwortzuordnung",
 PARENT_ACCOUNT:"Elternkontakt mit Benutzerkonto – Verknüpfung separat prüfen",
 PARENT_AMBIGUOUS:"Mehrere passende Elternprofile",
 PARENT_UNAVAILABLE:"Passendes Elternprofil nicht für Zuordnung geeignet",
 PARENT_NAME_INCOMPLETE:"Name des Elternkontakts unvollständig",
 PARENT_LOOKUP_LIMIT:"Elternprofile nicht eindeutig abgrenzbar",
 ROUTE_NOT_CONFIRMED:"Antwortzuordnung noch nicht bestätigt"
} as const;
export type ContactHoldReason=keyof typeof CONTACT_HOLD_LABELS;
export type ContactBatchRow={id:string;group:string;review:boolean;eligibility:ContactEligibility;holdReason?:ContactHoldReason};

/** Exactly one campaign status per reviewed subject; source quality is only a detail. */
export function campaignContactSummary(rows:readonly ContactBatchRow[]){
 return rows.reduce((s,row)=>{
  switch(row.eligibility){
   case "ROUTE_READY":s.ready++;break;
   case "CSV_ROUTE_PENDING":s.automatic++;break;
   case "IMPORT_ONLY":s.excluded++;break;
   case "ROUTE_HELD":case "POLICY_UNAVAILABLE":
    s.held++;
    if(row.review)s.contactExceptions++;
    else s.routingExceptions++;
    const reason=row.holdReason??(row.eligibility==="POLICY_UNAVAILABLE"?"POLICY_UNAVAILABLE":"ROUTE_NOT_CONFIRMED");
    s.reasons[reason]=(s.reasons[reason]??0)+1;
    break;
  }
  return s;
 },{ready:0,automatic:0,held:0,excluded:0,contactExceptions:0,routingExceptions:0,reasons:{} as Partial<Record<ContactHoldReason,number>>});
}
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

/** Synchronize only the exact pending subjects returned by an authorized read. */
export async function reviewAndSynchronizeContacts(ids:string[],read:(ids:string[])=>Promise<ContactBatchResponse>,sync?: (ids:string[])=>Promise<ContactBatchResponse>):Promise<ContactBatchResponse>{
 const matches=(expected:string[],rows:ContactBatchRow[])=>rows.length===expected.length&&new Set(rows.map(r=>r.id)).size===expected.length&&rows.every(r=>expected.includes(r.id));
 const result=await read(ids);if(!result.ok||!sync)return result;
 if(!matches(ids,result.rows))return {ok:false,reason:"RETRY"};
 const pending=result.rows.filter(r=>r.eligibility==="CSV_ROUTE_PENDING").map(r=>r.id);
 if(!pending.length)return result;
 const updated=await sync(pending);if(!updated.ok)return updated;
 if(!matches(pending,updated.rows))return {ok:false,reason:"RETRY"};
 const byId=new Map(updated.rows.map(r=>[r.id,r]));
 return {ok:true,rows:result.rows.map(r=>byId.get(r.id)??r)};
}
