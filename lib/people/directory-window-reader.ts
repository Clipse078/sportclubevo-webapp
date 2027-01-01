import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { getPersonDirectoryRows, mapDirectoryRows } from "./queries";
import { familyDirectoryChildren } from "./family-edges";
import { buildDirectoryWindow, parseDirectoryFilter, type DirectoryFilter, type DirectoryWindow } from "./directory-window";
import { selectStructuredDirectoryPage } from "./directory-window-sql";

type StructuredReadDb = Pick<Prisma.TransactionClient,"$queryRaw">;

/** One SQL statement selects counts, family labels and details under the same
 * PostgreSQL snapshot. Apply the canonical display mapper only to that page. */
export async function readStructuredDirectoryWindow(db:StructuredReadDb,tenantId:string,day:string,includeContact:boolean,filter:DirectoryFilter):Promise<DirectoryWindow> {
  const {ids,family,details,...counts}=await selectStructuredDirectoryPage(db,tenantId,day,includeContact,filter);
  if (!ids.length) return {...counts,rows:[]};
  const people=mapDirectoryRows(tenantId,details.map(person=>({
    ...person,personMemberships:person.personMemberships.map(m=>({
      ...m,startsAt:new Date(m.startsAt+"T00:00:00.000Z"),endsAt:m.endsAt?new Date(m.endsAt+"T00:00:00.000Z"):null,
    })),
  })),includeContact,true);
  const names=new Map<string,string[]>();
  for(const {parentId,childName} of family){
    const children=names.get(parentId)??[];
    children.push(childName);
    names.set(parentId,children);
  }
  const byId=new Map(people.map(row=>[row.id,row]));
  // A broken projection must not silently shorten a page or change its counts.
  const rows=ids.map(id=>{
    const person=byId.get(id);
    if(!person)throw Error("Directory page changed during read");
    return {...person,linkedChildren:names.get(id)};
  });
  return {...counts,rows};
}

/** Structured filters/page navigation run within PostgreSQL. Text remains on
 * exact existing JavaScript names, derived labels and Unicode matching until
 * a compact SQL search has independent parity evidence. No change to search. */
export async function readPersonDirectoryWindow(tenantId:string,day:string,includeContact:boolean,input:unknown):Promise<DirectoryWindow> {
  if(!tenantId)throw Error("Tenant required");
  const filter=parseDirectoryFilter(input);
  if(!filter.query){
    return readStructuredDirectoryWindow(prisma,tenantId,day,includeContact,filter);
  }
  const [people,edges]=await Promise.all([
    getPersonDirectoryRows(tenantId,day,includeContact,false),
    includeContact?familyDirectoryChildren(tenantId,day):[],
  ]);
  const names=new Map<string,string[]>();
  for(const {parentId,childName} of edges){
    const children=names.get(parentId)??[];
    children.push(childName);
    names.set(parentId,children);
  }
  const window=buildDirectoryWindow(people.map(p=>({...p,linkedChildren:names.get(p.id)})),filter);
  if(!window.rows.length)return window;
  const images=await prisma.person.findMany({where:{tenantId,id:{in:window.rows.map(row=>row.id)}},select:{id:true,imageUrl:true}});
  const imageById=new Map(images.map(row=>[row.id,row.imageUrl]));
  return {...window,rows:window.rows.map(row=>({...row,imageUrl:imageById.get(row.id)??null}))};
}
