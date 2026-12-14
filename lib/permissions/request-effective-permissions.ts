/**
 * SCE-PERF-01 — per-request deduplication for live RBAC resolution.
 * Still evaluates against the DB via EffectivePermissionResolver; only repeats
 * within the same server request are skipped.
 */

import { cache } from "react";
import { prisma } from "@/lib/db/prisma";
import { recordSceHotfixLogin01DuplicateProbe } from "@/lib/incident/sce-hotfix-login-01-trace";
import {
  createEffectivePermissionResolver,
  type EffectivePermissionsResult,
} from "@/lib/permissions/services/effective-permission-resolver";

const tenantCacheKey = (tenantId: string | undefined) => tenantId ?? "__no_tenant__";

export const getRequestEffectivePermissions = cache(
  async (
    userId: string,
    tenantId: string | undefined,
  ): Promise<EffectivePermissionsResult> => {
    recordSceHotfixLogin01DuplicateProbe("getRequestEffectivePermissions");
    const resolver = createEffectivePermissionResolver(prisma, { requestScoped: true });
    return resolver.getEffectivePermissions({ userId, tenantId });
  },
);

/** Stable cache partition key for explicit tenant overrides in permission gates. */
export function requestEffectivePermissionsCacheKey(
  userId: string,
  tenantId: string | undefined,
): [string, string] {
  return [userId, tenantCacheKey(tenantId)];
}
