import type { Prisma } from "@prisma/client";

/** Organisation currently supports the root and two descendant levels.
 * A missing, inactive, foreign or cyclic parent must never become an
 * implicit root for audiences, team placement or publication.
 */
export const maxOrgUnitDepth = 3;

export function rootedOrgUnits<T extends {id:string;parentId:string|null}>(units:readonly T[]):T[] {
  const children=new Map<string,T[]>();
  const queue:{unit:T;depth:number}[]=[];
  for(const unit of units){
    if(unit.parentId===null)queue.push({unit,depth:1});
    else {
      const group=children.get(unit.parentId)??[];
      group.push(unit);
      children.set(unit.parentId,group);
    }
  }
  const seen=new Set<string>();
  for(let i=0;i<queue.length;i++){
    const {unit,depth}=queue[i];
    if(seen.has(unit.id))continue;
    seen.add(unit.id);
    if(depth<maxOrgUnitDepth)for(const child of children.get(unit.id)??[])queue.push({unit:child,depth:depth+1});
  }
  return units.filter(unit=>seen.has(unit.id));
}

export function activeRootedOrgUnits<T extends {id:string;parentId:string|null;status:string;archivedAt:unknown}>(units:readonly T[]):T[] {
  return rootedOrgUnits(units.filter(unit=>unit.status==="ACTIVE"&&unit.archivedAt===null));
}

export function activeRootedOrgUnitWhere(tenantId:string):Prisma.OrgUnitWhereInput {
  const active={tenantId,status:"ACTIVE" as const,archivedAt:null};
  const root={...active,parentId:null};
  return {...active,OR:[
    {parentId:null},
    {parent:{...active,OR:[{parentId:null},{parent:root}]}},
  ]};
}
