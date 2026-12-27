import "server-only";
import { prisma } from "@/lib/db/prisma";
import { readFreshRecordSources } from "@/lib/permissions/services/effective-permission-resolver";
import { directMessageScope, type DirectMessageScope } from "./route-access";

/** No client-provided tenant key or cached role list may widen the audience.
 * The second read verifies exact ACTIVE tenant membership and effective grants. */
export async function resolveLiveDirectMessageScope(input: {
  tenantId: string; userId: string;
}): Promise<DirectMessageScope> {
  const tenant = await prisma.tenant.findFirst({
    where: { id: input.tenantId, status: "ACTIVE" }, select: { key: true },
  });
  if (!tenant) return "NONE";
  const snapshot = await readFreshRecordSources(prisma, { ...input, tenantKey: tenant.key });
  return snapshot ? directMessageScope(snapshot) : "NONE";
}
