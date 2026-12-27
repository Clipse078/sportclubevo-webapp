import "server-only";
import type { Prisma } from "@prisma/client";
import { activeAdmin } from "./operation-roles";
import { readFreshRecordSources } from "@/lib/permissions/services/effective-permission-resolver";
import { PERMISSIONS as P } from "@/lib/permissions/permissions";
import { VEREINSLEITUNG_DEMO_PERMISSIONS } from "@/lib/nav/vereinsleitung-access";

type Db = Pick<Prisma.TransactionClient, "user"|"tenant"|"tenantMembership"|"userRole"|"userPermissionOverride">;
type Requirements = {material?: boolean; people?: boolean; teams?: boolean};
/** The action already bound the authenticated session and tenant. Recheck
 * current tenant-wide authority using the very transaction that appends data.
 * Do not rely on cached request permissions or allow an organisational role
 * or a direct override to substitute for an existing required role. */
export async function currentOperationAuthority(db: Db, tenantId:string, userId:string, required:Requirements = {}) {
  if(!await db.user.findFirst({where:{id:userId,...activeAdmin(tenantId)},select:{id:true}}))return false;
  if(!required.material&&!required.people&&!required.teams)return true;
  const tenant=await db.tenant.findFirst({where:{id:tenantId,status:"ACTIVE"},select:{key:true}});
  if(!tenant)return false;
  const rights=await readFreshRecordSources(db,{tenantId,tenantKey:tenant.key,userId});
  if(!rights)return false;
  const has=(key:string)=>!rights.denied.has(key)&&(rights.tenant.includes(key)||rights.platform.includes(key));
  const roleHas=(key:string)=>rights.inherited.has(key)&&has(key);
  if(required.people&&!roleHas(P.PEOPLE_VIEW))return false;
  if(required.teams&&!roleHas(P.TEAMS_VIEW))return false;
  if(required.material||required.teams){
    if(!VEREINSLEITUNG_DEMO_PERMISSIONS.some(has))return false;
    if(!rights.legacyDomainAdmin&&!await db.userRole.findFirst({where:{
      userId,orgUnitId:null,scopeMode:null,user:{isActive:true},
      role:{isArchived:false,isTemplate:false,canAccessVereinsleitung:true},
      OR:[{tenantId:null,role:{scope:"PLATFORM",tenantId:null}},
        {tenantId,role:{scope:"TENANT",tenantId}}],
    },select:{id:true}}))return false;
  }
  return true;
}

export function concurrentOperation(error:unknown){
  return typeof error==="object"&&error!==null&&"code" in error&&error.code==="P2034";
}
