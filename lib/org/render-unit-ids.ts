import { cache } from "react";
import { loadOrgUnitIds } from "./queries";

// A render may need the same memberships for actor visibility and task scope.
// Cache only the scoped read. Each consumer owns its array and its access checks.
const readUnits = cache((userId: string, tenantId: string) => loadOrgUnitIds(userId, tenantId));

export async function getRenderUnitIds(userId: string, tenantId: string) {
  return [...await readUnits(userId, tenantId)];
}
