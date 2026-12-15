import { getRequestEffectivePermissions } from "@/lib/permissions/request-effective-permissions";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { prisma } from "@/lib/db/prisma";
import { defaults } from "./move-policy";

export async function canSetMovePolicy(tenantId:string,userId:string){
  const {tenant}=await getRequestEffectivePermissions(userId,tenantId);
  return tenant.includes(PERMISSIONS.ROLES_MANAGE)&&tenant.includes(PERMISSIONS.PLANNING_ALLOCATIONS_MANAGE);
}

export async function readMovePolicy(tenantId:string){
  return await prisma.tenantMovePolicy.findUnique({where:{tenantId},
    select:{revision:true,training:true,match:true,tournament:true,club:true}})??defaults;
}
