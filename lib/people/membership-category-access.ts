import { PERMISSIONS } from "@/lib/permissions/permissions";

/** Existing all-of authority for tenant membership taxonomy configuration. */
export const MEMBERSHIP_CATEGORY_MANAGE_PERMISSIONS = [
  PERMISSIONS.USERS_MANAGE_MEMBERSHIPS, PERMISSIONS.ORG_MANAGE, PERMISSIONS.PEOPLE_MANAGE,
] as const;
