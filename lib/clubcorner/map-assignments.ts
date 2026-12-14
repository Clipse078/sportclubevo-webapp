import type { reconcileClubcorner } from "./reconcile";
type Entry = ReturnType<typeof reconcileClubcorner>["members"][number];
export type TeamTarget = { id:string; externalIds:readonly string[]; aliases:readonly string[] };
export type FunctionTarget = { id:string; aliases:readonly string[] };
const normalize=(s:string)=>s.normalize("NFC").trim().replace(/\s+/g," ").toLowerCase();
export function mapAssignments(entry:Entry, teams:readonly TeamTarget[], functions:readonly FunctionTarget[]) {
  const assignments:{kind:"player"|"trainer"|"staff"|"functionary";targetId:string;sourceRole:string}[]=[];
  const unresolved:{kind:string;source:string;reason:string}[]=[];
  const seen=new Set<string>();
  function add(kind:typeof assignments[number]["kind"],source:string,ids:string[],sourceRole="") {
    const unique=[...new Set(ids)];
    if(unique.length!==1){unresolved.push({kind,source,reason:unique.length?"ambiguous":"unmapped"});return;}
    const key=JSON.stringify([kind,unique[0],sourceRole]);
    if(!seen.has(key)){seen.add(key);assignments.push({kind,targetId:unique[0],sourceRole});}
  }
  const aliases=(name:string)=>name.trim()?teams.filter(t=>t.aliases.some(a=>normalize(a)===normalize(name))).map(t=>t.id):[];
  const m=entry.member;
  if(m.player.active){
    const rows=entry.playerRows.filter(p=>p.teamId||p.team);
    if(rows.length) for(const p of rows) add("player",p.teamId||p.team,p.teamId?teams.filter(t=>t.externalIds.includes(p.teamId)).map(t=>t.id):aliases(p.team));
    else add("player",m.player.team,aliases(m.player.team));
  }
  if(m.trainer.active) add("trainer",m.trainer.team,aliases(m.trainer.team));
  if(m.staff.active) add("staff",m.staff.team,aliases(m.staff.team),m.staff.function);
  if(m.functionary.active) add("functionary",m.functionary.function,m.functionary.function.trim()?functions.filter(f=>f.aliases.some(a=>normalize(a)===normalize(m.functionary.function))).map(f=>f.id):[],m.functionary.function);
  return {assignments,unresolved};
}
