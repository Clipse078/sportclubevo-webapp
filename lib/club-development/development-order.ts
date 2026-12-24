export function arrange<T extends {id:string}>(rows:T[], ids:string[]=[]){
  const positions=new Map(ids.map((id,i)=>[id,i]));
  return [...rows].sort((a,b)=>(positions.get(a.id)??Infinity)-(positions.get(b.id)??Infinity));
}

export function mergeOrder(stored:string[], visible:string[], before:unknown, after:unknown){
  if(!Array.isArray(before)||!Array.isArray(after)||before.length!==visible.length||
    after.length!==visible.length||new Set(after).size!==visible.length)return null;
  const allowed=new Set(visible);
  if(after.some(id=>!allowed.has(id)))return null;
  const current=arrange(visible.map(id=>({id})),stored);
  if(current.some(({id},i)=>id!==before[i]))return null;
  let index=0;
  return stored.map(id=>allowed.has(id)?after[index++]:id).concat(after.slice(index)) as string[];
}
