import "server-only";
import { prisma } from "@/lib/db/prisma";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { readFreshRecordSources } from "@/lib/permissions/services/effective-permission-resolver";

type ContactPermissionSnapshot = {
  tenant: readonly string[];
  platform: readonly string[];
  denied: ReadonlySet<string>;
};

export function canReadCommunicationContactDetails(access: ContactPermissionSnapshot | null): boolean {
  return !!access && [PERMISSIONS.PEOPLE_CONTACT_VIEW, PERMISSIONS.PEOPLE_CONTACT_MANAGE].some(key =>
    !access.denied.has(key) && (access.tenant.includes(key) || access.platform.includes(key)));
}

export async function readLiveCommunicationContactDetails(tenantId: string, userId: string): Promise<boolean> {
  const tenant = await prisma.tenant.findFirst({where:{id:tenantId,status:"ACTIVE"},select:{key:true}});
  return !!tenant && canReadCommunicationContactDetails(await readFreshRecordSources(prisma, {tenantId,tenantKey:tenant.key,userId}));
}
