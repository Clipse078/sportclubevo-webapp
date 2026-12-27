import {prisma} from "@/lib/db/prisma";
import {getActiveTenantId} from "@/lib/tenants/active-tenant";
import {getRequestAuthSession} from "@/lib/auth/get-request-auth-session";
import {consentOperationPermission} from "./session-access";
import {loadConsentSessionActor} from "./session-record-access";
import type {PermissionKey} from "@/lib/permissions/permissions";
import type {ConsentWriteDependencies} from "./write-service";

/** Server-internal factory, not a server action. No role grants or public proof issuance.
 * Transaction-local calls bypass request-cached permissions and use the same database snapshot. */
export function createSessionConsentWriteDependencies(expectedTenantId:string,additional:readonly PermissionKey[]=[]):ConsentWriteDependencies{
 const authorize:ConsentWriteDependencies["authorize"]=async(operation,tx)=>{
  const key=consentOperationPermission(operation);
  if(!key || !expectedTenantId || await getActiveTenantId()!==expectedTenantId)return null;
  const session=await getRequestAuthSession();
  return loadConsentSessionActor(tx??prisma,expectedTenantId,session?.user,[key,...additional]);
 };
 return {db:prisma,authorize,authorizeInTransaction:authorize};
}
