export type AudienceUnit={id:string;name:string;parentId?:string|null};
export const unitLimit=100;

// A convenience for explicit preview choices, never a server-side grant.
// Roots and children must both belong to the supplied active set. An
// inactive intermediate unit breaks the path. No partial bulk selection.
export function descendantChoices(units:AudienceUnit[],chosen:string[]){
  const known=new Set(units.map(u=>u.id));
  const children=new Map<string,string[]>();
  for(const u of units){
    if(!u.parentId||!known.has(u.parentId))continue;
    const group=children.get(u.parentId)??[];
    group.push(u.id);
    children.set(u.parentId,group);
  }
  if(known.size!==units.length||chosen.some(id=>!known.has(id)))return null;
  const visited=new Set(chosen);
  const queue=Array.from(visited);
  const start=queue.length;
  for(let i=0;i<queue.length;i++){
    for(const child of children.get(queue[i])??[]){
      if(visited.has(child))continue;
      visited.add(child);
      queue.push(child);
    }
  }
  // With a single parent per unit, a reachable cycle has no external
  // parent. Walking from the reachable roots must cover the entire set.
  const roots=units.filter(u=>visited.has(u.id)&&(!u.parentId||!visited.has(u.parentId))).map(u=>u.id);
  for(let i=0;i<roots.length;i++){
    for(const child of children.get(roots[i])??[])roots.push(child);
  }
  if(roots.length!==visited.size)return null;
  return queue.slice(start);
}
