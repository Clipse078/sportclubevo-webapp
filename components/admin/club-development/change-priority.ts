"use server";

import { revalidatePath } from "next/cache";
import { getRequestAuthSession } from "@/lib/auth/get-request-auth-session";
import { getActorContext } from "@/lib/visibility/get-actor-context";
import { requireTargetAccess } from "@/lib/visibility/visibility-guards";
import {
  canManageClubStrategy,
} from "@/lib/club-development/club-strategy-service";

import { prisma } from "@/lib/db/prisma";
import { writeAuditRecord } from "@/lib/audit/audit-record";
import type { TaskPriority } from "@prisma/client";
import { updateAufgabePriorityAction } from "@/app/(admin)/dashboard/aufgaben/actions";

export async function changePriority(kind:"Target"|"ClubStrategy"|"Task",id:string,before:TaskPriority,priority:TaskPriority){
 const valid=["LOW","NORMAL","HIGH","URGENT"];
 if(typeof id!=="string" || !/^[a-zA-Z0-9_-]{1,128}$/.test(id) ||
    !valid.includes(priority)||!valid.includes(before)||!["Target","ClubStrategy","Task"].includes(kind))return false;
 const user=(await getRequestAuthSession())?.user;
 const tenantId=user?.activeTenantId;
 if(!user?.id||!tenantId||user.isImpersonating)return false;
 if(kind==="Task"){
   const data=new FormData();
   data.set("taskId",id);
   data.set("priority",priority);
   return (await updateAufgabePriorityAction(data)).ok;
 }
 const actor=await getActorContext(user,tenantId);
 if(actor.tenantId!==tenantId||!canManageClubStrategy(actor))return false;
 if(kind==="Target"&&!(await requireTargetAccess({actor,id,access:"write"})).ok)return false;
 const updated=await prisma.$transaction(async tx=>{
   const args={where:{tenantId,id,priority:before},data:{priority}};
   const result=kind==="Target"?await tx.target.updateMany(args):await tx.clubStrategy.updateMany(args);
   if(!result.count)return false;
   await writeAuditRecord(tx,{tenantId,actorUserId:user.id,moduleKey:"targets",entityType:kind,entityId:id,
    action:"UPDATED",beforeJson:{priority:before},afterJson:{priority}});
   return true;
 });
 revalidatePath("/vereinsleitung/club-entwicklung");
 if(kind==="Target")revalidatePath("/vereinsleitung/targets/"+id);
 return updated;
}
