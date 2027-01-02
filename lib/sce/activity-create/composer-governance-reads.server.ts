import "server-only";
import type { Session } from "next-auth";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { hasPermission } from "@/lib/permissions/has-permission";
import type { SceActivityCreateKind } from "@/lib/sce/activity-composer/types";
import { SCE_ACTIVITY_DEFAULT_PUBLICATION_AUTHORITY } from "@/lib/sce/activity-governance/types";
import { resolvePersonIdForUser } from "@/lib/sce/activity-governance/persistence/resolve-person-id";
import { loadSceActivityClubGovernancePolicy } from "@/lib/sce/activity-governance/persistence/load-club-governance-policy";
import { resolvePersonEffectiveActivityGovernance } from "@/lib/sce/activity-governance/persistence/resolve-person-effective-governance";

/**
 * Read-only composer projection, bound to the already validated session and
 * exact actor of one menu bundle. The standalone loaders and commit routes
 * keep their own live checks; the menu builder also checks current rights and
 * membership again before returning anything to the browser.
 */
export function createComposerGovernanceReads(tenantId: string, userId: string, session: Session) {
  if (!tenantId || !userId || session.user?.id !== userId || session.user.activeTenantId !== tenantId ||
      !session.user.activeMembershipId) throw new Error("Composer governance actor mismatch");

  const heldPermissions = new Set(Object.values(PERMISSIONS).filter(key => hasPermission(session, key)));
  let person: ReturnType<typeof resolvePersonIdForUser> | undefined;
  let policy: ReturnType<typeof loadSceActivityClubGovernancePolicy> | undefined;

  return async (activityType: SceActivityCreateKind) => {
    const personId = await (person ??= resolvePersonIdForUser(tenantId, userId));
    if (!personId) {
      const key = activityType === "TRAINING" ? PERMISSIONS.TRAININGS_MANAGE : PERMISSIONS.EVENTS_MANAGE;
      return {
        activityType, personId: "unlinked", mayCreate: heldPermissions.has(key),
        publicationAuthority: SCE_ACTIVITY_DEFAULT_PUBLICATION_AUTHORITY,
        approvalStrategy: "ANY_ONE" as const, validatorPersonIds: [],
      };
    }

    // All four standalone loaders request the same whole-club policy. Share
    // that one read, but retain the live, type-specific creator override check.
    const clubPolicy = await (policy ??= loadSceActivityClubGovernancePolicy(tenantId));
    return resolvePersonEffectiveActivityGovernance({ tenantId, personId, activityType, heldPermissions }, clubPolicy);
  };
}
