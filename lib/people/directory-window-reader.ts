import { prisma } from "@/lib/db/prisma";
import { getPersonDirectoryRows } from "./queries";
import { familyDirectoryChildren } from "./family-edges";
import { buildDirectoryWindow, parseDirectoryFilter, type DirectoryWindow } from "./directory-window";

/** A globally filtered, bounded response. The current exact classification
 * projection is still tenant-wide on the server; only the selected page reads
 * image URLs and crosses the server/client boundary. Never page the family
 * ambiguity universe before resolving all candidates. */
export async function readPersonDirectoryWindow(tenantId:string,day:string,includeContact:boolean,input:unknown):Promise<DirectoryWindow> {
  if(!tenantId)throw Error("Tenant required");
  const filter=parseDirectoryFilter(input);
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
