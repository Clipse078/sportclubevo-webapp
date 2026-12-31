import { resolveMatchcenterMonthWindow } from "@/lib/matchcenter/month-range";
import { parseProgrammeUrlState } from "@/lib/programme-engine/programme-url";
import type { ProgrammeActivityKind, ProgrammeQueryInput } from "@/lib/programme-engine/types";
import { PROGRAMME_ACTIVITY_KINDS } from "@/lib/programme-engine/types";

/** Calendar navigation must change the query window, not only the grid label. */
export function resolveTeamProgrammeWorkspace(raw:Record<string,string|string[]|undefined>, now:Date,timeZone:string,showMatches:boolean){
  const state=parseProgrammeUrlState(raw);
  const allowedKinds:ProgrammeActivityKind[]=PROGRAMME_ACTIVITY_KINDS.filter(kind=>showMatches||kind!=="MATCH");
  const unavailableFilter=state.activityKinds.length>0&&!state.activityKinds.some(kind=>allowedKinds.includes(kind));
  state.activityKinds=state.activityKinds.filter(kind=>allowedKinds.includes(kind));
  const month=resolveMatchcenterMonthWindow({now,timeZone,monthParam:state.month});
  if(state.month)state.month=month.param;
  const currentMonth=resolveMatchcenterMonthWindow({now,timeZone}).param;
  const useMonth=state.view==="kalender"||Boolean(state.month);
  const range:Pick<ProgrammeQueryInput,"temporal"|"from"|"to">=useMonth?{temporal:"range",from:month.from,to:month.to}:{temporal:state.temporal};
  return {state,month,currentMonth,range,allowedKinds,unavailableFilter};
}
