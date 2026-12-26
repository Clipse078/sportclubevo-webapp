import type { PermissionKey } from "./permissions";

export type SystemAccessRole = "SCE_SUPERADMIN" | "TENANT_ADMIN" | "USER";

// Compare resolved access for one membership at one instant. Callers must expand
// scopes against the same snapshot and authorise the reviewer separately.
// This is a read-only comparison, never a permission resolver or grant API.
type AccessSnapshot = {
  tenantId: string;
  userId: string;
  membershipBinding: string;
  effectiveAt: number;
  role: SystemAccessRole;
  rights: readonly {
    permission: PermissionKey;
    scope: "self" | "team" | "unit" | "tenant" | "record";
    targetId: string;
  }[];
};

function indexRights(snapshot: AccessSnapshot) {
  const result = new Map<string, AccessSnapshot["rights"][number]>();
  for (const right of snapshot.rights) {
    if (!right.targetId.trim() ||
      (right.scope === "tenant" && right.targetId !== snapshot.tenantId) ||
      (right.scope === "self" && right.targetId !== snapshot.userId)) {
      throw new Error("Invalid access review scope");
    }
    const { permission, scope, targetId } = right;
    result.set(JSON.stringify([permission, scope, targetId]), { permission, scope, targetId });
  }
  return result;
}

export function compareMembershipAccess(before: AccessSnapshot, after: AccessSnapshot) {
  if (!before.membershipBinding?.trim() || before.membershipBinding !== after.membershipBinding ||
    !before.tenantId.trim() || !before.userId.trim() ||
    before.tenantId !== after.tenantId || before.userId !== after.userId ||
    !Number.isFinite(before.effectiveAt) || before.effectiveAt !== after.effectiveAt) {
    throw new Error("Access reviews require the same membership and instant");
  }
  const current = indexRights(before);
  const proposed = indexRights(after);
  const added = [...proposed].filter(([key]) => !current.has(key)).map(([, right]) => right);
  const removed = [...current].filter(([key]) => !proposed.has(key)).map(([, right]) => right);
  const roleChange = before.role === after.role ? null : { from: before.role, to: after.role };
  return { added, removed, roleChange, changed: Boolean(roleChange || added.length || removed.length) };
}
