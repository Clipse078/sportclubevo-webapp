"use server";

import { prisma } from "@/lib/db/prisma";
import { getRequestAuthSession } from "@/lib/auth/get-request-auth-session";
import { ownAccountMembershipScope } from "@/lib/auth/active-tenant-membership";
import { loadLivePersonalTaskSnapshot } from "./live-personal-task-snapshot";
import { personalTaskRevision } from "./personal-task-revision";

export async function readPersonalTaskRevision(): Promise<{ status:"ok"; revision:string } | { status:"unavailable" | "retry" }> {
  try {
    // No client supplied tenant/account/format or task identifiers.
    const session=await getRequestAuthSession();
    const scope=session?.user?ownAccountMembershipScope(session.user):null;
    if(!scope) return {status:"unavailable"};
    const tenant=await prisma.tenant.findFirst({where:{id:scope.tenantId,status:"ACTIVE"},select:{locale:true,timezone:true}});
    if(!tenant) return {status:"unavailable"};
    const snapshot=await loadLivePersonalTaskSnapshot({tenantId:scope.tenantId,userId:scope.userId,fmtCfg:tenant});
    const revision=personalTaskRevision(snapshot);
    return revision?{status:"ok",revision}:{status:"unavailable"};
  }catch{
    // No details, task data or credentials in the response. Client backs off.
    return {status:"retry"};
  }
}
