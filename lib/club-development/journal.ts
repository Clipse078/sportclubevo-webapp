import { prisma } from "@/lib/db/prisma";

// Only call after the enclosing workspace has authorised this specific record.
export async function journal(tenantId:string, entityType:"Task"|"Target"|"ClubStrategy", entityId:string) {
  const rows = await prisma.auditLog.findMany({
    where:{tenantId,entityType,entityId,moduleKey:"development.lifecycle"},
    orderBy:[{createdAt:"desc"},{id:"desc"}],
    select:{id:true,action:true,createdAt:true,afterJson:true,actorUser:{select:{firstName:true,lastName:true}}},
  });
  return rows.map(({id,action,createdAt,afterJson,actorUser})=>{
    const data = afterJson as {reason?:string;source?:string;fields?:string[];status?:string};
    return {id,action,at:createdAt.toISOString(),by:[actorUser?.firstName,actorUser?.lastName].join(" ").trim() || "Ohne Benutzerangabe",
      note:data?.reason || [data?.source!==entityType && data?.source,data?.status,action==="UPDATE"&&data?.fields?.join(", ")].filter(Boolean).join(" · ")};
  });
}
