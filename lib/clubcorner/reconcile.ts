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
export function reconcileClubcorner(members:Member[],players:Player[]) {
  const index=new Map<string,Member[]>();
  const groups=new Map<string,Player[]>();
  const assignments=new Map<string,Player[]>();
  for(const m of members){
    const k=key(m); if(k) index.set(k,[...(index.get(k)??[]),m]);
  }
  for(const p of players) groups.set(p.passNumber,[...(groups.get(p.passNumber)??[]),p]);
  const unresolved:{passNumber:string;reason:"missing-identity"|"conflicting-identity"|"unmatched"|"ambiguous"|"multiple-pass-numbers"}[]=[];
  const proposals=new Map<string,{passNumber:string;rows:Player[]}[]>();
  for(const [passNumber,rows] of groups){
    const keys=new Set(rows.map(key));
    if(keys.has(null)){unresolved.push({passNumber,reason:"missing-identity"});continue;}
    if(keys.size!==1){unresolved.push({passNumber,reason:"conflicting-identity"});continue;}
    const candidates=index.get(key(rows[0])!)??[];
    if(candidates.length!==1){unresolved.push({passNumber,reason:candidates.length?"ambiguous":"unmatched"});continue;}
    const id=candidates[0].personId;
    proposals.set(id,[...(proposals.get(id)??[]),{passNumber,rows}]);
  }
  for(const [id,entries] of proposals){
    if(entries.length!==1){for(const e of entries) unresolved.push({passNumber:e.passNumber,reason:"multiple-pass-numbers"});continue;}
    assignments.set(id,entries[0].rows);
  }
  return {members:members.map(member=>({member,playerRows:assignments.get(member.personId)??[]})),unresolved,matchedPassNumbers:assignments.size};
}
