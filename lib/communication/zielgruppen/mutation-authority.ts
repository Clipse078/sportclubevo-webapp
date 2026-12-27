import "server-only";
import type { Prisma } from "@prisma/client";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { readFreshRecordSources } from "@/lib/permissions/services/effective-permission-resolver";

export type ZielgruppeActor={tenantKey:string;userId:string};
export type ZielgruppeAccessDb=Pick<Prisma.TransactionClient,"tenantMembership"|"userRole"|"userPermissionOverride">;

/** Mutations preserve the explicit manage grant. A legacy menu/admin fallback,
 * scoped assignment, stale session or explicit DENY cannot grant group edits. */
export async function hasZielgruppeMutationAuthority(db:ZielgruppeAccessDb,tenantId:string,actor:ZielgruppeActor) {
  const access=await readFreshRecordSources(db,{tenantId,tenantKey:actor.tenantKey,userId:actor.userId});
  return !!access && !access.denied.has(PERMISSIONS.COMMUNICATION_ZIELGRUPPEN_MANAGE) &&
    (access.tenant.includes(PERMISSIONS.COMMUNICATION_ZIELGRUPPEN_MANAGE) ||
      access.platform.includes(PERMISSIONS.COMMUNICATION_ZIELGRUPPEN_MANAGE));
}

export function zielgruppeActorFromSession(user:{
  id?:string|null; effectiveUserId?:string|null; actorUserId?:string|null;isImpersonating?:boolean|null;
}|undefined, tenantKey:string):ZielgruppeActor|null {
  if (!user?.id || user.isImpersonating || (user.effectiveUserId && user.effectiveUserId!==user.id) ||
      (user.actorUserId && user.actorUserId!==user.id)) return null;
  return {userId:user.id,tenantKey};
}
