import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

describe("SCE-PERF-01 request-scoped RBAC cache", () => {
  it("uses React cache for live EffectivePermissionResolver reads", () => {
    const source = readFileSync(
      join(process.cwd(), "lib/permissions/request-effective-permissions.ts"),
      "utf8",
    );
    expect(source).toContain('import { cache } from "react"');
    expect(source).toContain("getRequestEffectivePermissions");
    expect(source).toContain("getEffectivePermissions");
  });

  it("resolves platform and tenant permissions concurrently when tenantId is set", () => {
    const source = readFileSync(
      join(process.cwd(), "lib/permissions/services/effective-permission-resolver.ts"),
      "utf8",
    );
    expect(source).toContain("Promise.all([");
    expect(source).toContain("resolveCombinedPlatformAndTenantRoleKeys(this.prisma, userId, tenantId)");
    expect(source).toContain(".then(tenantMembershipGrantsAccess)");
    expect(source).toContain("getActiveRenderMembership(this.prisma, userId, tenantId)");
    expect(source).toContain("if (active)");
  });

  it("permission gates delegate to getRequestEffectivePermissions", () => {
    const requireAny = readFileSync(
      join(process.cwd(), "lib/permissions/require-any-permission.ts"),
      "utf8",
    );
    const requireOne = readFileSync(
      join(process.cwd(), "lib/permissions/require-permission.ts"),
      "utf8",
    );
    const resolveAny = readFileSync(
      join(process.cwd(), "lib/permissions/resolve-request-any-permission.ts"),
      "utf8",
    );
    expect(requireAny).toContain("await resolveRequestAnyPermission(");
    expect(resolveAny).toContain("await getRequestEffectivePermissions(");
    expect(resolveAny).not.toContain("createEffectivePermissionResolver(prisma)");
    const release = readFileSync(join(process.cwd(), "lib/match-squad/player-release-auth.ts"), "utf8");
    expect(release).toContain("getRequestEffectivePermissions(input.userId, input.tenantId)");
    expect(requireOne).toContain("getRequestEffectivePermissions");
    expect(requireAny).not.toContain("createEffectivePermissionResolver(prisma)");
    expect(requireOne).not.toContain("createEffectivePermissionResolver(prisma)");
  });
});
