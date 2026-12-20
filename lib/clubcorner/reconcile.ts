import type { parseClubcornerMembers, parseClubcornerPlayers } from "./parse-exports";
type Member = ReturnType<typeof parseClubcornerMembers>[number];
type Player = ReturnType<typeof parseClubcornerPlayers>[number];
type Identity = Pick<Member,"firstName"|"lastName"|"birthDate">;
function key(p:Identity):string|null {
  const normalize=(s:string)=>s.normalize("NFC").trim().replace(/\s+/g," ").toLowerCase();
  const date=p.birthDate.trim();
  const match=/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(date);
  const iso=match ? match[3]+"-"+match[2].padStart(2,"0")+"-"+match[1].padStart(2,"0") : date;
  if(!p.firstName.trim()||!p.lastName.trim()||!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const parsed=new Date(iso+"T00:00:00Z");
  if(!Number.isFinite(parsed.getTime())||parsed.toISOString().slice(0,10)!==iso) return null;
  return JSON.stringify([normalize(p.firstName),normalize(p.lastName),iso]);
}
// Each bucket is private to this review. Append once instead of copying a
// growing registration list for every repeated row or competing pass.
function append<T>(map:Map<string,T[]>,key:string,value:T){
  const bucket=map.get(key);
  if(bucket)bucket.push(value);else map.set(key,[value]);
}
export function reconcileClubcorner(members:Member[],players:Player[]) {
  const index=new Map<string,Member[]>();
  const groups=new Map<string,Player[]>();
  const assignments=new Map<string,Player[]>();
  for(const m of members){
    const k=key(m); if(k) append(index,k,m);
  }
  for(const p of players) append(groups,p.passNumber,p);
  const unresolved:{passNumber:string;reason:"missing-identity"|"conflicting-identity"|"unmatched"|"ambiguous"|"multiple-pass-numbers"}[]=[];
  const proposals=new Map<string,{passNumber:string;rows:Player[]}[]>();
  for(const [passNumber,rows] of groups){
    // Missing identity takes precedence over conflicting identity. Compute
    // each row's key only once, including single-registration pass groups.
    let identityKey:string|null=null,conflicting=false,missing=false;
    for(const row of rows){
      const candidate=key(row);
      if(candidate===null){missing=true;break;}
      if(identityKey===null) identityKey=candidate;
      else if(identityKey!==candidate) conflicting=true;
    }
    if(missing||identityKey===null){unresolved.push({passNumber,reason:"missing-identity"});continue;}
    if(conflicting){unresolved.push({passNumber,reason:"conflicting-identity"});continue;}
    const candidates=index.get(identityKey)??[];
    if(candidates.length!==1){unresolved.push({passNumber,reason:candidates.length?"ambiguous":"unmatched"});continue;}
    const id=candidates[0].personId;
    append(proposals,id,{passNumber,rows});
  }
  for(const [id,entries] of proposals){
    if(entries.length!==1){for(const e of entries) unresolved.push({passNumber:e.passNumber,reason:"multiple-pass-numbers"});continue;}
    assignments.set(id,entries[0].rows);
  }
  return {members:members.map(member=>({member,playerRows:assignments.get(member.personId)??[]})),unresolved,matchedPassNumbers:assignments.size};
}
