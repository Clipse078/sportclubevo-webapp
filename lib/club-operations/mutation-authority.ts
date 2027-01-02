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
  const operatorWhere={id:userId,...activeAdmin(tenantId)};
  if(!required.material&&!required.people&&!required.teams){
    return Boolean(await db.user.findFirst({where:operatorWhere,select:{id:true}}));
  }
  // Resolve the active tenant key and the same live operator predicate in one
  // read. The membership ties the matching operator to this exact tenant;
  // activeAdmin still requires the unscoped tenant role and no direct denial.
  // Keep the independent fresh role/membership snapshot and board gate below.
  const tenant=await db.tenant.findFirst({where:{
    id:tenantId,status:"ACTIVE",
    tenantMemberships:{some:{userId,isActive:true,user:operatorWhere}},
  },select:{key:true}});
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

export { concurrentOperation } from "./mutation-conflict";
