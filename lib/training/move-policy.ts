export const activities = ["training","match","tournament","club"] as const;
export type Activity = typeof activities[number];
export type MovePolicy = Record<Activity,boolean> & {revision:number};
export const defaults:MovePolicy = {training:true,match:true,tournament:true,club:true,revision:0};

export function validPolicy(value:unknown):value is MovePolicy {
  if(!value||typeof value!=="object"||Array.isArray(value))return false;
  const data=value as MovePolicy;
  return Object.keys(data).length===5 && Number.isSafeInteger(data.revision)&&data.revision>=0&&
    activities.every(k=>typeof data[k]==="boolean");
}

export function allowsDirect(policy:MovePolicy|null,activity:Activity,resources:readonly string[]){
  return resources.length===0 && policy?.[activity]===false;
}
