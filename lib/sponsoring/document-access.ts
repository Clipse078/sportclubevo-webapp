import "server-only";
import { cache } from "react";
import { prisma } from "@/lib/db/prisma";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { requireSponsorRouteAccess } from "./sponsor-route-access";

export async function documentAccess() {
  const access=await requireSponsorRouteAccess();
  if(!access.canChangeSponsorStatus)return null;
  return await mayManageDocuments(access.tenant.id,access.userId)?access:null;
}

export const mayManageDocuments=cache(async (tenantId:string,userId:string)=>{
  const authorised=await prisma.user.findFirst({
    where:{
      id:userId,isActive:true,tenantMemberships:{some:{tenantId,isActive:true}},
      userRoles:{some:{tenantId,orgUnitId:null,role:{
        tenantId,scope:"TENANT",isArchived:false,isTemplate:false,
        rolePermissions:{some:{permission:{key:PERMISSIONS.SPONSORING_MANAGE}}}
      }}}
    },select:{id:true}
  });
  return Boolean(authorised);
});
