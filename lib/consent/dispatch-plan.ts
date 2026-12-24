export function pagesOf<T>(items:readonly T[],size=25){
 if(!Number.isInteger(size)||size<1||size>25)throw Error("Invalid batch");
 return Array.from({length:Math.ceil(items.length/size)},(_,i)=>items.slice(i*size,(i+1)*size));
}
export function reminderDue(sent:number,now:number,count:number,intervals:readonly number[],answered:boolean){
 return !answered&&Number.isInteger(count)&&count>=0&&count<intervals.length&&now>=sent+intervals[count]*86400000;
}
export async function runBatches<T>(rows:readonly T[],execute:(batch:T[])=>Promise<boolean>,stop:()=>boolean){
 let processed=0;
 for(const batch of pagesOf(rows)){
  if(stop()||!await execute(batch))break;
  processed+=batch.length;
 }
 return processed;
}

// At most 25 people are reviewed by the existing recipient-review boundary;
// at most 10 READY people can be prepared in one hourly onboarding run.
export const ONBOARDING_REVIEW_LIMIT=25;
export const ONBOARDING_PREPARATION_LIMIT=10;
const HOUR_MS=3_600_000;

/**
 * Move the review window with elapsed hours, so unchanged held contacts at
 * the start of the stable ID-ordered pool do not monopolize every run.
 * This is only a review candidate window, never sending authorization.
 */
export function onboardingReviewWindow(ids:readonly string[],now:number,since:number):string[]{
 if(!ids.length||!Number.isFinite(now)||!Number.isFinite(since)||since>now)return [];
 if(ids.length<=ONBOARDING_REVIEW_LIMIT)return [...ids];
 const slot=Math.floor((now-since)/HOUR_MS);
 const start=(slot%ids.length)*ONBOARDING_REVIEW_LIMIT%ids.length;
 return Array.from({length:ONBOARDING_REVIEW_LIMIT},(_,i)=>ids[(start+i)%ids.length]);
}

export function onboardingReadyRows<T extends {state:string}>(rows:readonly T[]):T[]{
 return rows.filter(row=>row.state==="READY").slice(0,ONBOARDING_PREPARATION_LIMIT);
}

/** Compact NEW rows omit report details; approval readiness must be explicit. */
export function isFirstDispatchCandidate(row:{member?:boolean;csvMember?:boolean;mail?:string;adulthood?:boolean;age?:string;policyReady?:boolean}):boolean{
 return row.policyReady===true&&!!(row.member||row.csvMember)&&row.mail==="NEW"&&!row.adulthood&&(row.age==="ADULT"||row.age==="MINOR");
}
