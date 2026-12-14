import type { reconcileClubcorner } from "./reconcile";
type Entry = ReturnType<typeof reconcileClubcorner>["members"][number];
export type TeamTarget = { id:string; externalIds:readonly string[]; aliases:readonly string[] };
export type FunctionTarget = { id:string; aliases:readonly string[] };
const normalize=(s:string)=>s.normalize("NFC").trim().replace(/\s+/g," ").toLowerCase();

type AssignmentKind = "player" | "trainer" | "staff" | "functionary";
/** Build once per preview/import. Inputs must already be tenant and season scoped. */
export function createAssignmentMapper(teams:readonly TeamTarget[], functions:readonly FunctionTarget[]) {
  const external=new Map<string,Set<string>>(), aliases=new Map<string,Set<string>>(), roles=new Map<string,Set<string>>();
  function index(map:Map<string,Set<string>>, key:string, id:string) {
    if(!key || !id.trim()) return;
    const values=map.get(key) ?? new Set<string>();
    values.add(id); map.set(key,values);
  }
  for(const team of teams) {
    for(const id of team.externalIds) index(external,id.trim(),team.id);
    for(const alias of team.aliases) index(aliases,normalize(alias),team.id);
  }
  for(const role of functions) for(const alias of role.aliases) index(roles,normalize(alias),role.id);
  return (entry:Entry)=>{
    const assignments:{kind:AssignmentKind;targetId:string;sourceRole:string}[]=[];
    const unresolved:{kind:string;source:string;reason:string}[]=[];
    const seen=new Set<string>();
    function add(kind:AssignmentKind,source:string,ids:Set<string>|undefined,sourceRole="") {
      if(!ids || ids.size!==1){unresolved.push({kind,source,reason:ids?.size?"ambiguous":"unmapped"});return;}
      const targetId=ids.values().next().value!;
      const key=JSON.stringify([kind,targetId,sourceRole]);
      if(!seen.has(key)){seen.add(key);assignments.push({kind,targetId,sourceRole});}
    }
    const m=entry.member;
    if(m.player.active){
      const rows=entry.playerRows.filter(p=>p.teamId||p.team);
      if(rows.length) for(const p of rows) add("player",p.teamId||p.team,p.teamId?external.get(p.teamId.trim()):aliases.get(normalize(p.team)));
      else add("player",m.player.team,aliases.get(normalize(m.player.team)));
    }
    if(m.trainer.active) add("trainer",m.trainer.team,aliases.get(normalize(m.trainer.team)));
    if(m.staff.active) add("staff",m.staff.team,aliases.get(normalize(m.staff.team)),m.staff.function);
    if(m.functionary.active) add("functionary",m.functionary.function,roles.get(normalize(m.functionary.function)),m.functionary.function);
    return {assignments,unresolved};
  };
}

export function mapAssignments(entry:Entry, teams:readonly TeamTarget[], functions:readonly FunctionTarget[]) {
  return createAssignmentMapper(teams,functions)(entry);
}
