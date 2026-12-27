import type { PrismaClient } from "@prisma/client";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { readFreshRecordSources } from "@/lib/permissions/services/effective-permission-resolver";

export type ConsentDispatchOwner = { tenantId:string; actor:string; operatorId:string };
type Db = Pick<PrismaClient,"person"|"tenantMembership"|"userRole"|"userPermissionOverride">;
const required = [PERMISSIONS.CONSENT_LINK_ISSUE,PERMISSIONS.PEOPLE_CONTACT_VIEW,PERMISSIONS.PEOPLE_VIEW] as const;

/** A scheduled job is not authority. Resolve its exact current person, user,
 * tenant membership and tenant-wide permissions every time the worker checks
 * the operator. A scoped role or saved job cannot override a current denial. */
export async function loadConsentDispatchOperator(db:Db,owner:ConsentDispatchOwner) {
  const {tenantId,actor,operatorId}=owner;
  if(!tenantId || !actor || !operatorId) return null;
  const person=await db.person.findFirst({
    where:{tenantId,id:actor,isActive:true,tenant:{status:"ACTIVE"},user:{id:operatorId,isActive:true}},
    select:{tenant:{select:{key:true}},user:{select:{id:true,email:true}}},
  });
  if(!person?.user || person.user.id!==operatorId) return null;
  const rights=await readFreshRecordSources(db,{tenantId,tenantKey:person.tenant.key,userId:operatorId});
  if(!rights || !required.every(key=>!rights.denied.has(key)&&(rights.tenant.includes(key)||rights.platform.includes(key)))) return null;
  return person.user;
}
