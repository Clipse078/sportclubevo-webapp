import {MembershipCategoryPill} from "./MembershipCategoryManager";
export type MembershipPeriodDisplay={label:string;colorHex?:string|null;startsOn:string;endsOn?:string|null};
function day(value:string){const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(value);return m?m[3]+"."+m[2]+"."+m[1]:value;}
export function MembershipPeriodPill({period}:{period:MembershipPeriodDisplay}){
 return <span className="inline-flex max-w-full flex-wrap items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 py-1">
   {period.colorHex?<MembershipCategoryPill name={period.label} colorHex={period.colorHex}/>:<span className="text-xs font-semibold text-[var(--foreground)]">{period.label}</span>}
   <span className="text-xs text-[var(--text-2)] tabular-nums"><time dateTime={period.startsOn}>{day(period.startsOn)}</time>{period.endsOn?<> – <time dateTime={period.endsOn}>{day(period.endsOn)}</time></>:" · unbefristet"}</span>
 </span>
}
