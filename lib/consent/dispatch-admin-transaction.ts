import type { Prisma } from "@prisma/client";
import { loadConsentDispatchOperator, type ConsentDispatchOwner } from "./dispatch-operator-access";
import type { ConsentWriteDependencies, ConsentWriteAccess } from "./write-service";
import { requireCurrentConsentAccess } from "./write-service";

/** The queued action is not a transport call. It must nevertheless use the
 * same exact active operator and current permissions as the worker. A
 * missing trusted transactional adapter is not sufficient authority. */
export async function withDispatchAdminAuthority<T>(
  deps: ConsentWriteDependencies, access: ConsentWriteAccess, operatorId:string,
  run:(tx:Prisma.TransactionClient, owner:ConsentDispatchOwner)=>Promise<T>,
):Promise<T>{
  if(!operatorId||!deps.authorizeInTransaction)throw Error("Dispatch operator unavailable");
  const owner={tenantId:access.tenantId,actor:access.actorPersonId,operatorId};
  return deps.db.$transaction(async tx=>{
    await requireCurrentConsentAccess(deps,"ISSUE_LINK",tx,access);
    if(!await loadConsentDispatchOperator(tx,owner))throw Error("Dispatch operator changed");
    return run(tx,owner);
  },{isolationLevel:"Serializable"});
}
