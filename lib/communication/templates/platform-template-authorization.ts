import { prisma } from "@/lib/db/prisma";
import { templateDomainCapabilities } from "@/lib/permissions/domain-access-policy";
import { readFreshRecordSources } from "@/lib/permissions/services/effective-permission-resolver";
import { TeamCommunicationForbiddenError } from "@/lib/communication/team/team-communication-errors";

export async function resolvePlatformTemplateAuthorization(input: {
  tenantId: string;
  tenantKey: string;
  userId: string;
}): Promise<{ canView: boolean; canManage: boolean }> {
  const effective = await readFreshRecordSources(prisma, input);
  if (!effective) return { canView: false, canManage: false };
  return templateDomainCapabilities(effective, effective.legacyDomainAdmin);
}

export async function requirePlatformTemplateView(input: {
  tenantId: string;
  tenantKey: string;
  userId: string;
}): Promise<void> {
  const authz = await resolvePlatformTemplateAuthorization(input);
  if (!authz.canView) {
    throw new TeamCommunicationForbiddenError();
  }
}

export async function requirePlatformTemplateManage(input: {
  tenantId: string;
  tenantKey: string;
  userId: string;
}): Promise<void> {
  const authz = await resolvePlatformTemplateAuthorization(input);
  if (!authz.canManage) {
    throw new TeamCommunicationForbiddenError();
  }
}
