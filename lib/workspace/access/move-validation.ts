/**
 * WORKSPACE-01 — folder/document move validation (no effective-access widening).
 */

import { WorkspaceAccessInheritanceMode } from "@prisma/client";

import {
  computeEffectiveAccessPaths,
  type ResourceAccessChain,
} from "@/lib/workspace/access/effective-access";
import { levelPermits } from "@/lib/workspace/access/resource-level";
import type { AudienceRef, EffectiveAccessPath, WorkspaceResourceAccessNode } from "@/lib/workspace/access/types";

export class WorkspaceMoveValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "WorkspaceMoveValidationError";
  }
}

export function wouldFolderCycle(
  folderId: string,
  newParentId: string | null,
  parentLookup: (id: string) => string | null,
): boolean {
  if (!newParentId) return false;
  if (newParentId === folderId) return true;

  const visited = new Set<string>();
  let current: string | null = newParentId;
  while (current) {
    if (current === folderId) return true;
    if (visited.has(current)) return true;
    visited.add(current);
    current = parentLookup(current);
  }
  return false;
}

export function assertNoFolderCycle(input: {
  folderId: string;
  newParentId: string | null;
  parentLookup: (id: string) => string | null;
}): void {
  if (wouldFolderCycle(input.folderId, input.newParentId, input.parentLookup)) {
    throw new WorkspaceMoveValidationError(
      "Folder move would create an ancestry cycle.",
    );
  }
}

/**
 * Cross-parent move containment is stricter than the structural child-grant
 * check: a concrete person or team is not provably a member of an unrelated
 * dynamic audience for all future membership states. Preserve each old
 * predicate or prove a same-function, more tightly scoped role implication.
 * The same-tenant ORGANISATION condition is implicit in all workspace paths.
 */
function audienceImplies(candidate: AudienceRef, required: AudienceRef): boolean {
  if (required.kind === "ORGANISATION") return true;
  if (candidate.kind === "PERSON" && required.kind === "PERSON") return candidate.personId === required.personId;
  if (candidate.kind === "TEAM" && required.kind === "TEAM") return candidate.teamId === required.teamId;
  if (candidate.kind === "ORG_UNIT" && required.kind === "ORG_UNIT") return candidate.orgUnitId === required.orgUnitId;
  if (candidate.kind === "ROLE" && required.kind === "ROLE") {
    return candidate.functionKey === required.functionKey &&
      (!required.roleScopeOrgUnitId || candidate.roleScopeOrgUnitId === required.roleScopeOrgUnitId) &&
      (!required.roleScopeTeamId || candidate.roleScopeTeamId === required.roleScopeTeamId);
  }
  return false;
}

/** Every OR path in candidate must imply at least one original AND path with
 * the same or stronger access level. Do not compare audience counts or assume
 * different person, team, org or role audiences have the same membership. */
function pathsAreContained(candidate: readonly EffectiveAccessPath[], original: readonly EffectiveAccessPath[]): boolean {
  return candidate.every(path => original.some(previous =>
    levelPermits(previous.effectiveLevel, path.effectiveLevel) &&
    previous.requiredAudiences.every(required =>
      required.kind === "ORGANISATION" || path.requiredAudiences.some(audience => audienceImplies(audience, required)),
    ),
  ));
}

export function validateMoveDoesNotWidenEffectiveAccess(input: {
  resourceChainBefore: ResourceAccessChain;
  resourceChainAfter: ResourceAccessChain;
}): "NONE" | "REDUCTION" {
  const before = computeEffectiveAccessPaths(input.resourceChainBefore);
  const after = computeEffectiveAccessPaths(input.resourceChainAfter);
  if (!pathsAreContained(after, before)) {
    throw new WorkspaceMoveValidationError(
      "Move would widen effective access relative to previous parent envelope.",
    );
  }

  // Reverse containment distinguishes equivalent access from removal of an
  // audience/path or permission reduction, even when predicate counts match.
  return pathsAreContained(before, after) ? "NONE" : "REDUCTION";
}

export function buildChainAfterMove(
  resource: WorkspaceResourceAccessNode,
  newAncestors: readonly WorkspaceResourceAccessNode[],
): ResourceAccessChain {
  return {
    ancestors: newAncestors,
    resource,
  };
}

export function assertForeignParentRejected(input: {
  resourceTenantId: string;
  parentTenantId: string | null;
}): void {
  if (input.parentTenantId != null && input.parentTenantId !== input.resourceTenantId) {
    throw new WorkspaceMoveValidationError(
      "Cannot attach resource to a parent folder in another tenant.",
    );
  }
}

export function preserveExplicitRestrictionOnRoot(input: {
  accessInheritanceMode: WorkspaceAccessInheritanceMode;
}): boolean {
  return input.accessInheritanceMode === WorkspaceAccessInheritanceMode.EXPLICIT;
}

export function documentMoveUsesFolderEnvelope(): true {
  return true;
}
