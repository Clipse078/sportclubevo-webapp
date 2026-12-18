import {prisma} from "@/lib/db/prisma";
import {getActiveTenantId} from "@/lib/tenants/active-tenant";
import {resolveRequestAnyPermission} from "@/lib/permissions/resolve-request-any-permission";
import {authorizeConsentSessionWrite} from "./session-access";
import type {ConsentWriteDependencies} from "./write-service";
/** Server-internal factory, not a server action. No role grants or public proof issuance. */
export function createSessionConsentWriteDependencies(expectedTenantId:string):ConsentWriteDependencies{
 return {db:prisma,authorize:operation=>authorizeConsentSessionWrite(operation,expectedTenantId,{
  activeTenantId:getActiveTenantId,
  resolvePermission:resolveRequestAnyPermission,
  loadActor:async(userId,tenantId)=>{
   const membership=await prisma.tenantMembership.findFirst({
    where:{userId,tenantId,isActive:true,user:{isActive:true},tenant:{status:"ACTIVE"}},select:{id:true},
   });
   if(!membership)return null;
   const person=await prisma.person.findFirst({where:{tenantId,userId,isActive:true},select:{id:true}});
   return person?.id??null;
  },
 })};
}
