import { createHash } from "node:crypto";
import type { PersonalContext } from "@/lib/dashboard/personal-context/types";
import type { PersonalParticipationScope } from "./personal-participation-scope";

const sorted = (values: readonly string[]) => [...new Set(values)].sort();

/** Server-only comparison token for a persisted projection, not a grant,
 * session token, or resource-level authorization decision. No names or labels. */
export function personalScopeFingerprint(
  context: PersonalContext, permissionKeys: readonly string[], participationScope: PersonalParticipationScope,
): string {
  return createHash("sha256").update(JSON.stringify({
    tenantId: context.tenantId, userId: context.userId, personId: context.personId,
    hasActiveTenantMembership: context.hasActiveTenantMembership,
    permissions: sorted(permissionKeys),
    participationPersons: sorted(participationScope.personIds),
    participationRosters: sorted(participationScope.rosterPairs.map(pair => JSON.stringify(pair))),
    teams: [...context.teams].sort((a, b) => a.teamId.localeCompare(b.teamId)).map(row => [
      row.teamId, sorted(row.teamSeasonIds), sorted(row.kinds), sorted(row.assignmentFunctionKeys),
    ]),
    orgUnits: [...context.orgUnits].sort((a, b) => a.orgUnitId.localeCompare(b.orgUnitId)).map(row => [
      row.orgUnitId, sorted(row.sources), sorted(row.assignmentFunctionKeys),
    ]),
    assignments: [...context.assignments].sort((a, b) => a.assignmentId.localeCompare(b.assignmentId)).map(row => [
      row.assignmentId, row.orgUnitId, row.teamId, row.functionKey,
    ]),
  })).digest("hex");
}
