export type WeeklyReportOptions={weekly:boolean;onboarding:boolean;lastReport:Date|null};
const WEEK_MS=7*24*60*60*1000;

/** Evaluate the due window fail-closed; invalid or future history is not due. */
export function weeklyReportDue(options:WeeklyReportOptions,now:number):boolean{
 if(!Number.isFinite(now)||!(options.weekly||options.onboarding))return false;
 if(options.lastReport===null)return true;
 const last=options.lastReport.getTime();
 return Number.isFinite(last)&&now>=last&&now-last>=WEEK_MS;
}

/** Recheck the settings and report marker after preparing a snapshot. */
export function weeklyReportBindingMatches(snapshot:WeeklyReportOptions,current:WeeklyReportOptions,now:number):boolean{
 return snapshot.weekly===current.weekly&&snapshot.onboarding===current.onboarding&&
  (snapshot.lastReport?.getTime()??null)===(current.lastReport?.getTime()??null)&&weeklyReportDue(current,now);
}
