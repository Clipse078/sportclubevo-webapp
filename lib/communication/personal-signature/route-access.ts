import type { PermissionKey } from "@/lib/permissions/permissions";
import { INBOX_VIEW_PERMISSIONS } from "@/lib/communication/inbox/route-access";
import { TENANT_ADMINISTRATION_PERMISSIONS } from "@/lib/permissions/tenant-administration";

/** Self-service signature settings retain the existing inbox/tenant-admin gate. */
export const PERSONAL_SIGNATURE_ROUTE_PERMISSIONS: PermissionKey[] = [
  ...TENANT_ADMINISTRATION_PERMISSIONS,
  ...INBOX_VIEW_PERMISSIONS,
];
