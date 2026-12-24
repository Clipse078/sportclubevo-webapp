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
