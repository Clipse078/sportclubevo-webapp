import { redirect } from "next/navigation";
import type { PermissionKey } from "@/lib/permissions/permissions";
import { requirePlatformApiPermission } from "@/lib/permissions/require-platform-api-permission";

/** Global administration must not use a tenant or impersonated identity. */
export async function requirePlatformPagePermission(permission: PermissionKey) {
  const access = await requirePlatformApiPermission(permission);
  if (!access.ok) redirect(access.status === 401 ? "/login" : "/dashboard");
  return access.session;
}
