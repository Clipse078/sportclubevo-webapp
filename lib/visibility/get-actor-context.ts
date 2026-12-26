import { getActiveRenderMembership } from "@/lib/permissions/active-render-membership";
/**
 * getActorContext — async actor factory that hydrates orgUnitIds and targetGroupIds from DB.
 *
 * Use this instead of buildActorContext() in any server component or route
 * handler that runs visibility-filtered queries or centralized guards.
 * The orgUnitIds are required to evaluate visibleOrgUnitRefs on RESTRICTED
 * entities. The targetGroupIds are required to evaluate visibleTargetGroupRefs
 * (Phase D).
 *
 * Pattern:
 *   const actor = await getActorContext(session.user, tenant.id);
 *   // or inside an API route:
 *   const actor = await getActorContext(check.session.user, tenant.id);
 *
 * Backwards-compatible: if the user has no memberships, orgUnitIds and
 * targetGroupIds default to [] — no false-positive visibility grants.
 *
 * DB-resilient: if tables do not yet exist (pre-migration STAGE), queries are
 * caught and fall back to [] rather than crashing the request.
 *
 * Slice 11.2: tenantId parameter added. When provided, loadOrgUnitIds filters
 * memberships to the given tenant, preventing cross-tenant membership data
 * from entering ActorContext.
 *
 * Phase D: targetGroupIds now loaded in parallel with orgUnitIds. Both use
 * the same tenant scope for consistency.
 *
 * TODO: replace the DB queries with JWT-cached values once membership is
 *   included in the session token. Until then, this is 2 extra DB queries
 *   per request on visibility-gated endpoints.
 * TODO: pass tenantId from all callers once the session carries it.
 */

import { cache } from "react";
import { buildActorContext } from "./actor-context";
import { getRenderUnitIds } from "@/lib/org/render-unit-ids";
import { loadOrgUnitIds, loadTargetGroupIds } from "@/lib/org/queries";
import { prisma } from "@/lib/db/prisma";
import { getRequestEffectivePermissions } from "@/lib/permissions/request-effective-permissions";
import {
  logSceHotfixLogin01Step,
  logSceHotfixLogin01StepDone,
  logSceHotfixLogin01StepFailed,
  recordSceHotfixLogin01DuplicateProbe,
  sceHotfixLogin01TraceEnabled,
} from "@/lib/incident/sce-hotfix-login-01-trace";

// Share only within one server render after active membership is checked.
// Keep unscoped calls and all returned actor arrays independent.
const readRenderRoles = cache(async (userId: string, tenantId: string) =>
  prisma.userRole.findMany({
    where: {
      userId,
      tenantId,
      // Role-key visibility is club-wide. Unit assignments must be resolved separately.
      orgUnitId: null,
      scopeMode: null,
      role: { scope: "TENANT", tenantId, isArchived: false, isTemplate: false },
    },
    select: { role: { select: { key: true } } },
  }),
);

const readRenderScope = cache((userId: string, tenantId: string) =>
  Promise.all([getRenderUnitIds(userId, tenantId), loadTargetGroupIds(userId, tenantId)]),
);

type SessionUser = {
  id: string;
  roleKeys: string[];
  permissionKeys: string[];
};

/**
 * Build a fully-hydrated ActorContext, including orgUnitIds and targetGroupIds from DB.
 * Safe to call even if the user has no memberships — returns [] in each case.
 * Also safe when tables do not yet exist (falls back to []).
 *
 * Provide tenantId to restrict memberships to a single tenant (recommended).
 * Omitting tenantId loads all active memberships across tenants — acceptable
 * only as a backwards-compat fallback in single-tenant deployments.
 */
export async function getActorContext(user: SessionUser, tenantId?: string) {
  recordSceHotfixLogin01DuplicateProbe("getActorContext");
  const trace = sceHotfixLogin01TraceEnabled();
  if (trace) {
    logSceHotfixLogin01Step("actor-context");
  }

  let orgUnitIds: string[] = [];
  let targetGroupIds: string[] = [];
  let roleKeys = user.roleKeys ?? [];
  let permissionKeys = user.permissionKeys ?? [];

  async function loadScope() {
    if (trace) logSceHotfixLogin01Step("actor-org-scope");
    try {
      if (tenantId) {
        const [units, groups] = await readRenderScope(user.id, tenantId);
        orgUnitIds = [...units];
        targetGroupIds = [...groups];
      } else {
        [orgUnitIds, targetGroupIds] = await Promise.all([
          loadOrgUnitIds(user.id, tenantId),
          loadTargetGroupIds(user.id, tenantId),
        ]);
      }
      if (trace) logSceHotfixLogin01StepDone("actor-org-scope");
    } catch {
      // Missing scope tables grant no additional visibility.
    }
  }

  if (tenantId) {
    try {
      if (trace) {
        logSceHotfixLogin01Step("actor-membership");
      }
      let membership: { id: string } | null;
      try {
        membership = await getActiveRenderMembership(prisma, user.id, tenantId);
        if (trace) {
          logSceHotfixLogin01StepDone("actor-membership");
        }
      } catch (error) {
        if (trace) {
          logSceHotfixLogin01StepFailed("actor-membership", error);
        }
        throw error;
      }
      if (!membership) {
        const actor = buildActorContext(
          { id: user.id, roleKeys: [], permissionKeys: [] },
          [],
          [],
          tenantId,
        );
        if (trace) {
          logSceHotfixLogin01StepDone("actor-context");
        }
        return actor;
      }

      if (trace) {
        logSceHotfixLogin01Step("actor-permissions");
      }
      const scopeStarted = performance.now();
      const elapsed = () => Math.round(performance.now() - scopeStarted);
      let permissionsMs = 0;
      let orgMs = 0;
      let rolesMs = 0;
      const [effective, assignments] = await Promise.all([
        getRequestEffectivePermissions(user.id, tenantId).then((p) => { permissionsMs = elapsed(); return p; }),
        readRenderRoles(user.id, tenantId).then((rows) => { rolesMs = elapsed(); return rows; }),
        // Independent reads only after the active membership check succeeds.
        loadScope().then(() => { orgMs = elapsed(); }),
      ]);
      if (process.env.VERCEL_ENV === "preview" && elapsed() >= 100) {
        console.info("[SCE-ACTOR]", { permissionsMs, orgMs, rolesMs });
      }
      if (trace) {
        logSceHotfixLogin01StepDone("actor-permissions");
      }
      permissionKeys = [...effective.platform, ...effective.tenant];
      roleKeys = assignments.map((assignment) => assignment.role.key);
    } catch (error) {
      if (trace) {
        logSceHotfixLogin01StepFailed("actor-context", error);
      }
      return buildActorContext(
        { id: user.id, roleKeys: [], permissionKeys: [] },
        [],
        [],
        tenantId,
      );
    }
  }

  if (!tenantId) await loadScope();

  const actor = buildActorContext(
    { id: user.id, roleKeys, permissionKeys },
    orgUnitIds,
    targetGroupIds,
    tenantId,
  );
  if (trace) {
    logSceHotfixLogin01StepDone("actor-context");
  }
  return actor;
}
