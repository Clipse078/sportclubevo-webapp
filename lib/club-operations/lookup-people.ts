import "server-only";
import { prisma } from "@/lib/db/prisma";

// Server-only projection behind two separate, independently authorised actions.
export async function lookupPeople(tenant:string,term:string,activeOnly=true) {
  if(typeof term!=="string" || term.length>60 || /[%_\\\u0000-\u001f]/.test(term))return [];
  const query=term.trim();
  if(query.length<2)return [];
  const words=query.split(/\s+/);
  if(words.length>8)return [];
  const persons=await prisma.person.findMany({
    where:{tenantId:tenant,...(activeOnly?{isActive:true}:{}),AND:words.map(word=>({
      OR:[{firstName:{contains:word,mode:"insensitive" as const}},{lastName:{contains:word,mode:"insensitive" as const}}]
    }))},
    select:{id:true,firstName:true,lastName:true},
    orderBy:[{lastName:"asc"},{firstName:"asc"},{id:"asc"}],take:15
  });
  return persons.map(p=>({id:"person:"+p.id,name:[p.firstName,p.lastName].join(" ").trim()}));
}
