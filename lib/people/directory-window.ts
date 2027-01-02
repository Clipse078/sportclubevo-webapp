import { PERSON_FUNCTION_GROUPS } from "./functions";
import type { PersonDirectoryRow as DirectoryEntry } from "./queries";

export type PersonDirectoryRow = DirectoryEntry & { linkedChildren?: string[] };
export const DIRECTORY_PAGE_SIZE = 40;
export const DIRECTORY_ROLES = ["alle","spieler","trainer_staff","vereinsleitung","freiwillige","funktionen","mitglieder","ohne_zuordnung"] as const;
export type QuickFilter = typeof DIRECTORY_ROLES[number];
export type DirectoryFilter = { query:string; role:QuickFilter; orgUnitId:string; teamId:string; status:"active"|"inactive"; page:number };
export type DirectoryReadAction = (input:DirectoryFilter)=>Promise<{ok:true;page:DirectoryWindow}|{ok:false}>;
export type DirectoryWindow = { rows:PersonDirectoryRow[]; page:number; pages:number; total:number; allCount:number; statusCount:number; assignedCount:number };

export function initialDirectoryFilter(role:QuickFilter="alle"):DirectoryFilter {
  return {query:"",role,orgUnitId:"",teamId:"",status:"active",page:0};
}

export function parseDirectoryFilter(value:unknown):DirectoryFilter {
  if(!value || typeof value!=="object") throw Error("Invalid directory filter");
  const input=value as Partial<DirectoryFilter>;
  const validText=(s:unknown):s is string=>typeof s==="string" && s.length<=180 && !/[\u0000-\u001f\u007f]/.test(s);
  if(!validText(input.query)||!validText(input.orgUnitId)||!validText(input.teamId)||
     !DIRECTORY_ROLES.includes(input.role as QuickFilter)||(input.status!=="active"&&input.status!=="inactive")||
     typeof input.page!=="number"||!Number.isSafeInteger(input.page)||input.page<0||input.page>100_000)throw Error("Invalid directory filter");
  return {query:input.query.trim(),role:input.role!,orgUnitId:input.orgUnitId,teamId:input.teamId,status:input.status,page:input.page};
}

export const DIRECTORY_ROLE_FUNCTIONS: Record<string, string[]> = {
  spieler: ["SPIELER"],
  trainer_staff: [...PERSON_FUNCTION_GROUPS.TRAINER_STAFF, "CARE", "EQUIPMENT"],
  vereinsleitung: ["VEREINSFUNKTIONAER", "VORSTANDSMITGLIED", "PRAESIDENT", "VIZEPRAESIDENT", "KOORDINATOR"],
  freiwillige: ["FREIWILLIGER"],
};

export function classified(p: PersonDirectoryRow) {
  return !!(p.assignments.length || p.linkedChildren?.length || p.club?.player ||
    p.club?.functions.length || p.club?.external.length || p.club?.memberships.length);
}

export function badges(p: PersonDirectoryRow) {
  const c = p.club;
  if (!p.isActive && !classified(p)) return p.club?.account ? ["Benutzerkonto"] : [];
  if (!classified(p)) return c?.account ? ["Benutzerkonto", "Zuordnung prüfen"] : ["Zuordnung prüfen"];
  if (!c) return [];
  return [...new Set([
    ...(c.player && !p.assignments.some(a=>a.functionKey==="SPIELER") ? ["Spieler/in"] : []),
    ...(c.player && !p.assignments.some(a=>a.team) && !c.external.length ? ["Ohne Team"] : []),
    ...c.external.map(name=>name+" · Extern"), ...c.functions, ...c.memberships,
  ])];
}

export function matchesQuickFilter(person: PersonDirectoryRow, filter: QuickFilter): boolean {
  if (filter === "alle") return true;
  if (filter === "ohne_zuordnung") {
    return person.isActive && !classified(person);
  }
  if (filter === "trainer_staff" && person.trainerProfile) return true;
  if (filter === "spieler" && person.club?.player) return true;
  if (filter === "mitglieder") return !!person.club?.memberships.length;
  if (filter === "funktionen") return !!person.club?.functions.length;
  const keys = DIRECTORY_ROLE_FUNCTIONS[filter] ?? [];
  return person.assignments.some(
    (a) => a.status === "ACTIVE" && a.functionKey && keys.includes(a.functionKey),
  );
}


export function matchesDirectoryFilter(p:PersonDirectoryRow,filter:DirectoryFilter) {
  const q=filter.query.trim().toLowerCase();
  if(q&&!badges(p).some(b=>b.toLowerCase().includes(q))&&!p.name.toLowerCase().includes(q)&&
    !(p.email??"").toLowerCase().includes(q)&&!p.linkedChildren?.some(name=>name.toLowerCase().includes(q)))return false;
  return matchesQuickFilter(p,filter.role)&&(!filter.orgUnitId||p.assignments.some(a=>a.orgUnit?.id===filter.orgUnitId))&&
    (!filter.teamId||p.assignments.some(a=>a.team?.id===filter.teamId));
}

/** Input rows retain the database's last-name, first-name, ID order. Filter and
 * count before slicing; a family link may live beyond the selected page. */
export function buildDirectoryWindow(rows:readonly PersonDirectoryRow[],input:DirectoryFilter):DirectoryWindow {
  const filter=parseDirectoryFilter(input);
  const statusRows=rows.filter(p=>p.isActive===(filter.status==="active"));
  const matches=statusRows.filter(p=>matchesDirectoryFilter(p,filter));
  const pages=Math.max(1,Math.ceil(matches.length/DIRECTORY_PAGE_SIZE));
  const page=Math.min(filter.page,pages-1);
  return {rows:matches.slice(page*DIRECTORY_PAGE_SIZE,(page+1)*DIRECTORY_PAGE_SIZE),page,pages,total:matches.length,
    allCount:rows.length,statusCount:statusRows.length,assignedCount:statusRows.filter(classified).length};
}
