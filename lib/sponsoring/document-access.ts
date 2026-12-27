import "server-only";
import { noTenantDenial, tenantRoleGrant } from "../live-tenant-grant";
import { getRequestAuthSession } from "@/lib/auth/get-request-auth-session";
import type { PrismaClient } from "@prisma/client";
import { cache } from "react";
import { prisma } from "@/lib/db/prisma";
import { sponsorDocumentRoleKey } from "@/lib/permissions/workflow-role-prerequisites";
import { requireSponsorRouteAccess } from "./sponsor-route-access";

export async function documentAccess() {
  const access=await requireSponsorRouteAccess();
  if(!access.canChangeSponsorStatus)return null;
  return await mayManageDocuments(access.tenant.id,access.userId)?access:null;
}

export async function currentDocumentGrant(tenantId:string,userId:string,db:Pick<PrismaClient,"user">=prisma){
  const session=await getRequestAuthSession();
  if(!session || session.user.id!==userId || session.user.isImpersonating ||
    (session.user.effectiveUserId && session.user.effectiveUserId!==userId))return false;
  const authorised=await db.user.findFirst({
    where:{
      id:userId,isActive:true,tenantMemberships:{some:{tenantId,isActive:true,tenant:{status:"ACTIVE"}}},
      ...noTenantDenial(tenantId,[sponsorDocumentRoleKey]),
      userRoles:{some:tenantRoleGrant(tenantId,sponsorDocumentRoleKey)}
    },select:{id:true}
  });
  return Boolean(authorised);
}
export const mayManageDocuments=cache(currentDocumentGrant);
