export type ImportIdentity = {personId:string;firstName:string;lastName:string;birthDate:string};
/** Match the identity worker before building a batch for confirmation. */
export function invalidClubcornerIdentityFields(r:ImportIdentity,passNumber?:string|null){
 return [r.personId,r.firstName,r.lastName,r.birthDate,passNumber??""].some(v=>typeof v!=="string"||v.length>180||v.includes("\0"));
}
export type ExistingIdentity = {id:string;externalPersonId?:string|null;firstName:string;lastName:string;birthDate:string};
function key(p:Pick<ImportIdentity,"firstName"|"lastName"|"birthDate">){
 const norm=(s:string)=>s.normalize("NFC").trim().replace(/\s+/g," ").toLowerCase();
 const birthDate=p.birthDate.trim();
 const m=/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(birthDate);
 const d=m?m[3]+"-"+m[2].padStart(2,"0")+"-"+m[1].padStart(2,"0"):birthDate;
 if(!norm(p.firstName)||!norm(p.lastName)||!/^\d{4}-\d{2}-\d{2}$/.test(d))return null;
 const date=new Date(d+"T00:00:00Z");
 if(!Number.isFinite(date.getTime())||date.toISOString().slice(0,10)!==d)return null;
 return JSON.stringify([norm(p.firstName),norm(p.lastName),d]);
}
export function resolveExisting(incoming:readonly ImportIdentity[],existing:readonly ExistingIdentity[]){
 const byExternal=new Map<string,ExistingIdentity[]>(),byIdentity=new Map<string,ExistingIdentity[]>();
 for(const p of existing){
  if(p.externalPersonId)byExternal.set(p.externalPersonId,[...(byExternal.get(p.externalPersonId)??[]),p]);
  const k=key(p);if(k)byIdentity.set(k,[...(byIdentity.get(k)??[]),p]);
 }
 const plans=incoming.map(p=>{
  const k=key(p),external=byExternal.get(p.personId)??[],identity=k?byIdentity.get(k)??[]:[];
  const review=(reason:string)=>({personId:p.personId,action:"review" as const,reason});
  if(!p.personId||!k)return review("invalid-identity");
  if(external.length>1||identity.length>1)return review("ambiguous");
  if(external.length===1){
   if(key(external[0])!==k||identity.some(i=>i.id!==external[0].id))return review("identity-conflict");
   return {personId:p.personId,action:"match" as const,targetId:external[0].id};
  }
  if(identity.length===1){
   if(identity[0].externalPersonId)return review("external-id-conflict");
   return {personId:p.personId,action:"match" as const,targetId:identity[0].id};
  }
  return {personId:p.personId,action:"create" as const};
 });
 const counts=new Map<string,number>(),sourceCounts=new Map<string,number>(),identityCounts=new Map<string,number>();
 for(const p of incoming){sourceCounts.set(p.personId,(sourceCounts.get(p.personId)??0)+1);const k=key(p);if(k)identityCounts.set(k,(identityCounts.get(k)??0)+1);}
 for(const p of plans)if(p.action==="match")counts.set(p.targetId,(counts.get(p.targetId)??0)+1);
 return plans.map((p,i)=>((sourceCounts.get(p.personId)??0)>1||(identityCounts.get(key(incoming[i])??"")??0)>1||(p.action==="match"&&(counts.get(p.targetId)??0)>1))?{personId:p.personId,action:"review" as const,reason:"competing-source-records"}:p);
}


