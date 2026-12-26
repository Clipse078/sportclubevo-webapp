import { reviewerLabels } from "../reviewer-labels";

type Unit={id:string;parentId?:string|null;name:string};
// Private picker labels only. Do not persist them or feed them into the public projection.
// Parent context comes exclusively from the already scoped active set.
export function unitLabels(units:Unit[]) {
  const byId=new Map(units.map(u=>[u.id,u]));
  const key=(name:string)=>name.normalize("NFKC").trim().replace(/\s+/g," ").toLocaleLowerCase("de");
  const counts=new Map<string,number>();
  for(const {name} of units)counts.set(key(name),(counts.get(key(name))??0)+1);
  const choices=units.map(unit=>{
    if(counts.get(key(unit.name))===1)return unit;
    const path:string[]=[];
    const seen=new Set([unit.id]);
    let parent=unit.parentId;
    while(parent && !seen.has(parent) && path.length<4){
      const next=byId.get(parent);
      if(!next)break;
      path.unshift(next.name);
      seen.add(parent);
      parent=next.parentId;
    }
    return {id:unit.id,name:path.length?unit.name+" · "+path.join(" / "):unit.name};
  });
  return new Map(reviewerLabels(choices,"Einheit").map(u=>[u.id,u.name]));
}

type Line<T>={unit:T;depth:number;children:number};
export type Outline<T>={root:T;rows:Line<T>[]};
export function unitOutline<T extends Unit>(units:T[]):Outline<T>[] {
  const ids=new Set(units.map(u=>u.id));
  const children=new Map<string,T[]>();
  const roots:T[]=[];
  for(const unit of units){
    if(!unit.parentId || !ids.has(unit.parentId))roots.push(unit);
    else{
      const branch=children.get(unit.parentId)??[];
      branch.push(unit);
      children.set(unit.parentId,branch);
    }
  }
  const seen=new Set<string>();
  const groups:Outline<T>[]=[];
  // Append disconnected components once, including malformed legacy cycles.
  for(const root of [...roots,...units]){
    if(seen.has(root.id))continue;
    const rows:Line<T>[]=[];
    const stack=[{unit:root,depth:0}];
    while(stack.length){
      const {unit,depth}=stack.pop()!;
      if(seen.has(unit.id))continue;
      seen.add(unit.id);
      const direct=(children.get(unit.id)??[]).filter(c=>!seen.has(c.id));
      rows.push({unit,depth,children:direct.length});
      for(let i=direct.length-1;i>=0;i--)stack.push({unit:direct[i],depth:depth+1});
    }
    groups.push({root,rows});
  }
  return groups;
}

// Search temporarily reveals the ancestor path without changing collapsed branches.
export function visibleOutline<T extends Unit>(groups:Outline<T>[],term:string,collapsed:ReadonlySet<string>,teamMatches?:ReadonlySet<string>){
  const needle=term.trim().toLocaleLowerCase("de");
  return groups.map(({root,rows})=>{
    if(needle){
      const keep=new Set<string>();
      for(let i=rows.length-1;i>=0;i--){
        const {unit}=rows[i];
        if(keep.has(unit.id)||teamMatches?.has(unit.id)||unit.name.toLocaleLowerCase("de").includes(needle)){
          keep.add(unit.id);
          if(unit.parentId)keep.add(unit.parentId);
        }
      }
      return {root,rows:rows.filter(r=>keep.has(r.unit.id))};
    }
    let hiddenBelow=Infinity;
    return {root,rows:rows.filter(row=>{
      if(row.depth>hiddenBelow)return false;
      hiddenBelow=collapsed.has(row.unit.id)?row.depth:Infinity;
      return true;
    })};
  }).filter(g=>g.rows.length);
}
