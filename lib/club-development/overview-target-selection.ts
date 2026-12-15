export type OverviewScope = { ids: ReadonlySet<string> | null; limit: number };

// Only after visibility checks. A department with no targets must stay empty.
export function selectOverviewTargets<T extends {id:string;createdAt:Date}>(visible:T[],scope?:OverviewScope){
  if(!scope)return visible;
  return visible.filter(t=>!scope.ids||scope.ids.has(t.id))
    .sort((a,b)=>b.createdAt.getTime()-a.createdAt.getTime()||a.id.localeCompare(b.id))
    .slice(0,scope.limit);
}
