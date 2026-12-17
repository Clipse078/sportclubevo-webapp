import "server-only";

import { getActiveTenantUserIds } from "@/lib/tenants/active-tenant";

export type NotificationRecipientContext = {
  tenantId: string;
  userId: string;
};

export async function getNotificationRecipientContext(): Promise<NotificationRecipientContext | null> {
  return getActiveTenantUserIds();
}
