import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PrismaClient } from "@prisma/client";
import type { JWT } from "next-auth/jwt";

const mocks = vi.hoisted(() => ({
  resolveTenantMembershipContext: vi.fn(),
  resolveSessionPermissionKeys: vi.fn(),
  resolveSessionRoleKeys: vi.fn(),
  resolveSessionUserForTenant: vi.fn(),
  userFindUnique: vi.fn(),
  userFindFirst: vi.fn(),
  actorCanImpersonate: vi.fn(),
  targetGate: vi.fn(),
}));

vi.mock("@/lib/admin/users/tenant-impersonation", () => ({
  actorHasImpersonateTenantPermission: mocks.actorCanImpersonate,
  assertCanImpersonateTenantMember: mocks.targetGate,
}));

vi.mock("@/lib/auth/session-context", () => ({
  resolveTenantMembershipContext: mocks.resolveTenantMembershipContext,
  resolveSessionPermissionKeys: mocks.resolveSessionPermissionKeys,
  resolveSessionRoleKeys: mocks.resolveSessionRoleKeys,
  resolveSessionUserForTenant: mocks.resolveSessionUserForTenant,
}));

import {
  applyTokenToSessionUser,
  AUTHORIZATION_CONTEXT_VERSION,
  AUTHORIZATION_CONTEXT_MAX_AGE_MS,
  applyTrustedJwtState,
  issueTrustedSessionUpdateIntent,
  trustedUpdatePayload,
} from "@/lib/auth/trusted-session-state";

const prisma = {
  user: {
    findUnique: mocks.userFindUnique,
    findFirst: mocks.userFindFirst,
  },
} as unknown as PrismaClient;

const actorToken: JWT = {
  sub: "actor-1",
  authenticatedAt: 1_700_000_000_000,
  id: "actor-1",
  email: "actor@example.com",
  firstName: "Alice",
  lastName: "Actor",
  roleKeys: ["member"],
  permissionKeys: ["teams.view"],
  isImpersonating: false,
  actorUserId: "actor-1",
  actorEmail: "actor@example.com",
  actorName: "Alice Actor",
  effectiveUserId: "actor-1",
  activeTenantId: "tenant-a",
  activeMembershipId: "membership-a",
  availableTenants: [{ id: "tenant-a", key: "a", name: "Tenant A" }],
  authorizationContextVersion: AUTHORIZATION_CONTEXT_VERSION,
  authorizationContextRefreshedAt: Date.now(),
};

function cloneToken(token: JWT = actorToken): JWT {
  return structuredClone(token);
}

function liveUser(id: string, overrides: Record<string, unknown> = {}) {
  return {
    id,
    email: `${id}@example.com`,
    firstName: id === "actor-1" ? "Alice" : "Terry",
    lastName: id === "actor-1" ? "Actor" : "Target",
    isActive: true,
    passwordChangedAt: null,
    userRoles: [{ role: { key: "member" } }],
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.resolveTenantMembershipContext.mockImplementation(
    async (_prisma: unknown, userId: string) => ({
      activeTenantId: `tenant-${userId}`,
      activeMembershipId: `membership-${userId}`,
      availableTenants: [
        { id: `tenant-${userId}`, key: userId, name: `Tenant ${userId}` },
      ],
    }),
  );
  mocks.resolveSessionPermissionKeys.mockImplementation(
    async (_prisma: unknown, userId: string) => [`permission:${userId}`],
  );
  mocks.resolveSessionRoleKeys.mockResolvedValue(["member"]);
  mocks.resolveSessionUserForTenant.mockImplementation(
    async (_prisma: unknown, userId: string, tenantId: string) => {
      if (userId === "target-1" && tenantId === "tenant-a") {
        return {
          id: "target-1",
          email: "target-1@example.com",
          firstName: "Terry",
          lastName: "Target",
          roleKeys: ["member"],
          permissionKeys: ["permission:target-1"],
          activeTenantId: tenantId,
          activeMembershipId: "membership-target-1-tenant-a",
        };
      }
      return null;
    },
  );
  mocks.userFindUnique.mockImplementation(async ({ where }: { where: { id: string } }) =>
    liveUser(where.id),
  );
  mocks.userFindFirst.mockResolvedValue({ id: "target-1" });
  mocks.actorCanImpersonate.mockResolvedValue(true);
  mocks.targetGate.mockResolvedValue({ ok: true });
});

describe("generic client session update trust boundary", () => {
  const attackCases = [
    ["canonical user id", { id: "tenant-b-admin" }],
    ["token subject/identity", { sub: "tenant-b-admin", email: "evil@example.com" }],
    ["active tenant", { activeTenantId: "tenant-b" }],
    ["active membership", { activeMembershipId: "membership-b" }],
    [
      "available tenants",
      { availableTenants: [{ id: "tenant-b", key: "b", name: "Tenant B" }] },
    ],
    ["effective user", { effectiveUserId: "tenant-b-admin" }],
    ["roles", { roleKeys: ["super_admin"] }],
    ["permissions", { permissionKeys: ["*"] }],
    ["impersonation state", { isImpersonating: true }],
    ["actor id", { actorUserId: "tenant-b-admin" }],
    ["actor email", { actorEmail: "evil@example.com" }],
    ["actor name", { actorName: "Forged Actor" }],
    ["nonexistent tenant", { activeTenantId: "does-not-exist" }],
  ] as const;

  it.each(attackCases)("ignores forged %s", async (_label, userPayload) => {
    const token = cloneToken();
    const before = cloneToken(token);

    await applyTrustedJwtState(
      {
        token,
        trigger: "update",
        session: { user: userPayload },
      },
      prisma,
    );

    expect(token).toEqual(before);
    expect(mocks.userFindUnique).toHaveBeenCalledTimes(1);
  });

  it("ignores a combined cross-tenant admin impersonation payload", async () => {
    const token = cloneToken();
    const before = cloneToken(token);

    await applyTrustedJwtState(
      {
        token,
        trigger: "update",
        session: {
          __sceTrustedSessionUpdate: "browser-guessed-value",
          user: {
            id: "tenant-b-admin",
            sub: "tenant-b-admin",
            email: "admin@tenant-b.example",
            activeTenantId: "tenant-b",
            activeMembershipId: "membership-b",
            availableTenants: [{ id: "tenant-b", key: "b", name: "Tenant B" }],
            effectiveUserId: "tenant-b-admin",
            roleKeys: ["super_admin"],
            permissionKeys: ["*"],
            isImpersonating: true,
            actorUserId: "tenant-b-admin",
            actorEmail: "admin@tenant-b.example",
            actorName: "Forged Admin",
          },
        },
      },
      prisma,
    );

    expect(token).toEqual(before);
    expect(mocks.userFindUnique).toHaveBeenCalledTimes(1);
  });

  it("rebuilds pre-boundary tokens from the immutable JWT subject", async () => {
    const token = cloneToken({
      ...actorToken,
      id: "forged-user",
      effectiveUserId: "forged-user",
      activeTenantId: "foreign-tenant",
      permissionKeys: ["*"],
      isImpersonating: true,
      actorUserId: "forged-actor",
      authorizationContextVersion: undefined,
    });

    await applyTrustedJwtState(
      {
        token,
        trigger: "update",
        session: { user: { id: "another-forged-user", permissionKeys: ["*"] } },
      },
      prisma,
    );

    expect(mocks.userFindUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: "actor-1" } }),
    );
    expect(token).toMatchObject({
      sub: "actor-1",
      id: "actor-1",
      actorUserId: "actor-1",
      effectiveUserId: "actor-1",
      isImpersonating: false,
      activeTenantId: "tenant-actor-1",
      permissionKeys: ["permission:actor-1"],
      authorizationContextVersion: AUTHORIZATION_CONTEXT_VERSION,
    });
  });
});

describe("trusted login, session, and refresh behavior", () => {
  it("creates a normal token with an immutable canonical actor", async () => {
    const token: JWT = { sub: "actor-1" };

    await applyTrustedJwtState(
      {
        token,
        user: {
          id: "actor-1",
          email: "actor@example.com",
          firstName: "Alice",
          lastName: "Actor",
          roleKeys: ["member"],
          permissionKeys: ["teams.view"],
          activeTenantId: "tenant-a",
          activeMembershipId: "membership-a",
          availableTenants: [{ id: "tenant-a", key: "a", name: "Tenant A" }],
        },
      },
      prisma,
    );

    expect(token).toMatchObject({
      sub: "actor-1",
      id: "actor-1",
      actorUserId: "actor-1",
      effectiveUserId: "actor-1",
      isImpersonating: false,
      authorizationContextVersion: AUTHORIZATION_CONTEXT_VERSION,
    });
  });

  it("creates the client session explicitly from trusted token fields", () => {
    const session = applyTokenToSessionUser({ user: {} }, cloneToken());

    expect(session.user).toEqual({
      id: "actor-1",
      email: "actor@example.com",
      firstName: "Alice",
      lastName: "Actor",
      roleKeys: ["member"],
      permissionKeys: ["teams.view"],
      isImpersonating: false,
      actorUserId: "actor-1",
      actorEmail: "actor@example.com",
      actorName: "Alice Actor",
      effectiveUserId: "actor-1",
      activeTenantId: "tenant-a",
      activeMembershipId: "membership-a",
      availableTenants: [{ id: "tenant-a", key: "a", name: "Tenant A" }],
    });
  });

  it("leaves a normal session refresh unchanged", async () => {
    const token = cloneToken();
    const before = cloneToken(token);
    await applyTrustedJwtState({ token }, prisma);
    expect(token).toEqual(before);
  });

  it("refreshes presentation and authorization fields from live server state", async () => {
    mocks.userFindUnique
      .mockResolvedValueOnce(liveUser("actor-1"))
      .mockResolvedValueOnce(
        liveUser("actor-1", { firstName: "Updated", lastName: "Name" }),
      );
    const token = cloneToken();
    const capability = issueTrustedSessionUpdateIntent({
      kind: "refresh-effective-user",
      actorUserId: "actor-1",
    });

    await applyTrustedJwtState(
      {
        token,
        trigger: "update",
        session: trustedUpdatePayload(capability),
      },
      prisma,
    );

    expect(token).toMatchObject({
      firstName: "Updated",
      lastName: "Name",
      actorName: "Updated Name",
      activeTenantId: "tenant-actor-1",
      permissionKeys: ["permission:actor-1"],
    });
  });
});

describe("password-change session revocation", () => {
  it("keeps a session authenticated after passwordChangedAt valid", async () => {
    mocks.userFindUnique.mockResolvedValueOnce(
      liveUser("actor-1", { passwordChangedAt: new Date(1_699_999_999_999) }),
    );

    await expect(
      applyTrustedJwtState({ token: cloneToken() }, prisma),
    ).resolves.toMatchObject({ sub: "actor-1" });
  });

  it("rejects a session authenticated before passwordChangedAt", async () => {
    mocks.userFindUnique.mockResolvedValueOnce(
      liveUser("actor-1", { passwordChangedAt: new Date(1_700_000_000_001) }),
    );

    await expect(
      applyTrustedJwtState({ token: cloneToken() }, prisma),
    ).resolves.toBeNull();
  });

  it("keeps a valid session when passwordChangedAt is null", async () => {
    await expect(
      applyTrustedJwtState({ token: cloneToken() }, prisma),
    ).resolves.toMatchObject({ authenticatedAt: 1_700_000_000_000 });
  });

  it("does not let a client update refresh the original authentication time", async () => {
    mocks.userFindUnique.mockResolvedValueOnce(
      liveUser("actor-1", { passwordChangedAt: new Date(1_700_000_000_001) }),
    );
    const token = cloneToken();

    const result = await applyTrustedJwtState(
      {
        token,
        trigger: "update",
        session: {
          authenticatedAt: Date.now(),
          user: { authenticatedAt: Date.now() },
        },
      },
      prisma,
    );

    expect(result).toBeNull();
    expect(token.authenticatedAt).toBe(1_700_000_000_000);
  });

  it.each(["start-impersonation", "stop-impersonation"] as const)(
    "rejects revoked actors before trusted %s updates",
    async (kind) => {
      mocks.userFindUnique.mockResolvedValueOnce(
        liveUser("actor-1", { passwordChangedAt: new Date(1_700_000_000_001) }),
      );
      const token = cloneToken({
        ...actorToken,
        ...(kind === "stop-impersonation"
          ? {
              id: "target-1",
              effectiveUserId: "target-1",
              isImpersonating: true,
            }
          : {}),
      });
      const capability = issueTrustedSessionUpdateIntent(
        kind === "start-impersonation"
          ? {
              kind,
              actorUserId: "actor-1",
              targetUserId: "target-1",
            }
          : { kind, actorUserId: "actor-1" },
      );

      await expect(
        applyTrustedJwtState(
          {
            token,
            trigger: "update",
            session: trustedUpdatePayload(capability),
          },
          prisma,
        ),
      ).resolves.toBeNull();
      expect(mocks.userFindUnique).toHaveBeenCalledTimes(1);
    },
  );

  it("promotes a signed legacy iat without exposing it in the browser session", async () => {
    const token = cloneToken({
      ...actorToken,
      authenticatedAt: undefined,
      iat: 1_700_000_000,
    });

    const result = await applyTrustedJwtState({ token }, prisma);

    expect(result).toMatchObject({ authenticatedAt: 1_700_000_000_000 });
    expect(applyTokenToSessionUser({ user: {} }, token).user).not.toHaveProperty(
      "authenticatedAt",
    );
  });

  it.each([
    ["missing", { ...actorToken, authenticatedAt: undefined, iat: undefined }],
    ["malformed", { ...actorToken, authenticatedAt: "now" }],
  ])("fails closed for %s authentication time", async (_label, value) => {
    await expect(
      applyTrustedJwtState({ token: cloneToken(value as JWT) }, prisma),
    ).resolves.toBeNull();
  });

  it.each([
    ["deleted", null],
    ["inactive", liveUser("actor-1", { isActive: false })],
  ])("fails closed when the canonical actor is %s", async (_label, actor) => {
    mocks.userFindUnique.mockResolvedValueOnce(actor);
    await expect(
      applyTrustedJwtState({ token: cloneToken() }, prisma),
    ).resolves.toBeNull();
  });
});

describe("trusted impersonation lifecycle", () => {
  it("rejects an existing impersonated session when the effective user is no longer eligible", async () => {
    mocks.resolveSessionUserForTenant.mockResolvedValueOnce(null);
    const token = cloneToken({
      ...actorToken,
      id: "target-1",
      effectiveUserId: "target-1",
      isImpersonating: true,
      activeTenantId: "tenant-a",
    });

    const result = await applyTrustedJwtState({ token }, prisma);

    expect(result).toBeNull();
    expect(mocks.resolveSessionUserForTenant).toHaveBeenCalledWith(
      prisma,
      "target-1",
      "tenant-a",
    );
  });

  it("ends an ongoing delegated session when the original actor loses the tenant grant", async () => {
    mocks.actorCanImpersonate.mockResolvedValueOnce(false);
    const token = cloneToken({
      ...actorToken, id: "target-1", effectiveUserId: "target-1", isImpersonating: true,
    });
    await expect(applyTrustedJwtState({ token }, prisma)).resolves.toBeNull();
    expect(mocks.actorCanImpersonate).toHaveBeenCalledWith("actor-1", "tenant-a", prisma);
    expect(mocks.targetGate).not.toHaveBeenCalled();
    expect(mocks.resolveSessionUserForTenant).not.toHaveBeenCalled();
  });

  it("rechecks the actor during a trusted start and preserves the normal session if revoked", async () => {
    mocks.actorCanImpersonate.mockResolvedValueOnce(false);
    const token = cloneToken();
    const capability = issueTrustedSessionUpdateIntent({
      kind: "start-impersonation", actorUserId: "actor-1", targetUserId: "target-1",
    });
    await applyTrustedJwtState({ token, trigger: "update", session: trustedUpdatePayload(capability) }, prisma);
    expect(token.effectiveUserId).toBe("actor-1");
    expect(token.isImpersonating).toBe(false);
    expect(mocks.resolveSessionUserForTenant).not.toHaveBeenCalled();
  });

  it.each(["PLATFORM_TARGET", "PENDING_INVITATION", "CROSS_TENANT_OR_INACTIVE_MEMBERSHIP"])(
    "ends impersonation when target eligibility changes: %s", async reasonCode => {
      mocks.targetGate.mockResolvedValueOnce({ ok: false, reasonCode });
      const token = cloneToken({
        ...actorToken, id: "target-1", effectiveUserId: "target-1", isImpersonating: true,
      });
      const capability = issueTrustedSessionUpdateIntent({
        kind: "refresh-effective-user", actorUserId: "actor-1",
      });
      await expect(applyTrustedJwtState({
        token, trigger: "update", session: trustedUpdatePayload(capability),
      }, prisma)).resolves.toBeNull();
      expect(mocks.targetGate).toHaveBeenCalledWith({
        actorUserId: "actor-1", actorTenantId: "tenant-a", targetUserId: "target-1",
      }, prisma);
      expect(mocks.resolveSessionUserForTenant).not.toHaveBeenCalled();
    },
  );

  it("starts impersonation with server-derived effective identity and tenant", async () => {
    const token = cloneToken();
    const capability = issueTrustedSessionUpdateIntent({
      kind: "start-impersonation",
      actorUserId: "actor-1",
      targetUserId: "target-1",
    });

    await applyTrustedJwtState(
      {
        token,
        trigger: "update",
        session: trustedUpdatePayload(capability),
      },
      prisma,
    );

    expect(token).toMatchObject({
      sub: "actor-1",
      actorUserId: "actor-1",
      actorEmail: "actor@example.com",
      id: "target-1",
      effectiveUserId: "target-1",
      isImpersonating: true,
      activeTenantId: "tenant-a",
      activeMembershipId: "membership-target-1-tenant-a",
      permissionKeys: ["permission:target-1"],
      availableTenants: actorToken.availableTenants,
    });
    expect(mocks.resolveSessionUserForTenant).toHaveBeenCalledWith(
      prisma,
      "target-1",
      "tenant-a",
    );
  });

  it("pins impersonation to the actor tenant when the target belongs to multiple tenants", async () => {
    mocks.resolveSessionUserForTenant.mockImplementation(
      async (_prisma: unknown, userId: string, tenantId: string) => {
        expect(tenantId).toBe("tenant-a");
        if (userId !== "target-1") return null;
        return {
          id: "target-1",
          email: "target-1@example.com",
          firstName: "Terry",
          lastName: "Target",
          roleKeys: ["member"],
          permissionKeys: ["permission:tenant-a-only"],
          activeTenantId: "tenant-a",
          activeMembershipId: "membership-target-a",
        };
      },
    );
    const token = cloneToken();
    const capability = issueTrustedSessionUpdateIntent({
      kind: "start-impersonation",
      actorUserId: "actor-1",
      targetUserId: "target-1",
    });

    await applyTrustedJwtState(
      {
        token,
        trigger: "update",
        session: trustedUpdatePayload(capability),
      },
      prisma,
    );

    expect(token.activeTenantId).toBe("tenant-a");
    expect(token.permissionKeys).toEqual(["permission:tenant-a-only"]);
  });

  it("does not start impersonation without a capability issued for this actor", async () => {
    const token = cloneToken();
    const before = cloneToken(token);
    const capability = issueTrustedSessionUpdateIntent({
      kind: "start-impersonation",
      actorUserId: "different-actor",
      targetUserId: "target-1",
    });

    await applyTrustedJwtState(
      {
        token,
        trigger: "update",
        session: trustedUpdatePayload(capability),
      },
      prisma,
    );

    expect(token).toEqual(before);
    expect(mocks.userFindUnique).toHaveBeenCalledTimes(1);
  });

  it("consumes a trusted capability exactly once", async () => {
    const capability = issueTrustedSessionUpdateIntent({
      kind: "start-impersonation",
      actorUserId: "actor-1",
      targetUserId: "target-1",
    });
    const firstToken = cloneToken();
    const replayToken = cloneToken();

    await applyTrustedJwtState(
      {
        token: firstToken,
        trigger: "update",
        session: trustedUpdatePayload(capability),
      },
      prisma,
    );
    await applyTrustedJwtState(
      {
        token: replayToken,
        trigger: "update",
        session: trustedUpdatePayload(capability),
      },
      prisma,
    );

    expect(firstToken.effectiveUserId).toBe("target-1");
    expect(replayToken).toEqual(actorToken);
  });

  it("fails closed when the target user is inactive", async () => {
    mocks.resolveSessionUserForTenant.mockResolvedValueOnce(null);
    const token = cloneToken();
    const before = cloneToken(token);
    const capability = issueTrustedSessionUpdateIntent({
      kind: "start-impersonation",
      actorUserId: "actor-1",
      targetUserId: "target-1",
    });

    await applyTrustedJwtState(
      {
        token,
        trigger: "update",
        session: trustedUpdatePayload(capability),
      },
      prisma,
    );

    expect(token).toEqual(before);
  });

  it("does not start impersonation when the target has no live membership", async () => {
    mocks.resolveSessionUserForTenant.mockResolvedValueOnce(null);
    const token = cloneToken();
    const before = cloneToken(token);
    const capability = issueTrustedSessionUpdateIntent({
      kind: "start-impersonation",
      actorUserId: "actor-1",
      targetUserId: "target-1",
    });

    await applyTrustedJwtState(
      {
        token,
        trigger: "update",
        session: trustedUpdatePayload(capability),
      },
      prisma,
    );

    expect(token).toEqual(before);
  });

  it("does not start impersonation when target eligibility is revoked during setup", async () => {
    mocks.resolveSessionUserForTenant.mockResolvedValueOnce(null);
    const token = cloneToken();
    const before = cloneToken(token);
    const capability = issueTrustedSessionUpdateIntent({
      kind: "start-impersonation",
      actorUserId: "actor-1",
      targetUserId: "target-1",
    });

    await applyTrustedJwtState(
      {
        token,
        trigger: "update",
        session: trustedUpdatePayload(capability),
      },
      prisma,
    );

    expect(token).toEqual(before);
  });

  it("refreshes effective permissionKeys from live state on each jwt callback while impersonating", async () => {
    mocks.resolveSessionUserForTenant.mockResolvedValue({
      id: "target-1",
      email: "target-1@example.com",
      firstName: "Terry",
      lastName: "Target",
      roleKeys: ["member"],
      permissionKeys: ["teams.view"],
      activeTenantId: "tenant-a",
      activeMembershipId: "membership-target-1-tenant-a",
    });
    const token = cloneToken({
      ...actorToken,
      id: "target-1",
      effectiveUserId: "target-1",
      isImpersonating: true,
      permissionKeys: ["teams.manage"],
    });

    await applyTrustedJwtState({ token }, prisma);

    expect(token.permissionKeys).toEqual(["teams.view"]);
  });

  it("stops impersonation by restoring the subject actor from live state", async () => {
    const token = cloneToken({
      ...actorToken,
      id: "target-1",
      email: "target-1@example.com",
      firstName: "Terry",
      lastName: "Target",
      effectiveUserId: "target-1",
      isImpersonating: true,
      activeTenantId: "tenant-target-1",
      activeMembershipId: "membership-target-1",
    });
    const capability = issueTrustedSessionUpdateIntent({
      kind: "stop-impersonation",
      actorUserId: "actor-1",
    });

    await applyTrustedJwtState(
      {
        token,
        trigger: "update",
        session: trustedUpdatePayload(capability),
      },
      prisma,
    );

    expect(token).toMatchObject({
      sub: "actor-1",
      actorUserId: "actor-1",
      id: "actor-1",
      effectiveUserId: "actor-1",
      isImpersonating: false,
      activeTenantId: "tenant-actor-1",
      permissionKeys: ["permission:actor-1"],
    });
  });
});

describe("bounded authorization snapshot refresh", () => {
  it("refreshes old role and permission keys from the immutable actor, not client input", async () => {
    const token = cloneToken({
      ...actorToken,
      authorizationContextRefreshedAt: Date.now() - AUTHORIZATION_CONTEXT_MAX_AGE_MS,
      roleKeys: ["super_admin"],
      permissionKeys: ["teams.manage"],
    });
    mocks.resolveSessionRoleKeys.mockResolvedValueOnce(["member"]);
    mocks.resolveSessionPermissionKeys.mockResolvedValueOnce(["teams.view"]);
    await applyTrustedJwtState({ token, trigger: "update", session: { user: { roleKeys: ["super_admin"], permissionKeys: ["*"], activeTenantId: "foreign" } } }, prisma);
    expect(token.roleKeys).toEqual(["member"]);
    expect(token.permissionKeys).toEqual(["teams.view"]);
    expect(token.authenticatedAt).toBe(actorToken.authenticatedAt);
    expect(token.authorizationContextRefreshedAt).toBeGreaterThan(Date.now() - AUTHORIZATION_CONTEXT_MAX_AGE_MS);
    expect(mocks.resolveTenantMembershipContext).toHaveBeenCalledWith(prisma, "actor-1", "tenant-a");
    expect(mocks.resolveSessionRoleKeys).toHaveBeenCalledWith(prisma, "actor-1", "tenant-actor-1");
  });

  it("keeps fresh JWT presentation without re-querying the whole profile", async () => {
    const token = cloneToken({ ...actorToken, authorizationContextRefreshedAt: Date.now() });
    await applyTrustedJwtState({ token }, prisma);
    expect(mocks.userFindUnique).toHaveBeenCalledTimes(1); // existing actor security check
    expect(mocks.resolveSessionRoleKeys).not.toHaveBeenCalled();
    expect(mocks.resolveSessionPermissionKeys).not.toHaveBeenCalled();
  });

  it("rebuilds prior-version tokens even if their cached role snapshot looks fresh", async () => {
    const token = cloneToken({ ...actorToken, authorizationContextVersion: 1, roleKeys: ["super_admin"] });
    await applyTrustedJwtState({ token }, prisma);
    expect(token.authorizationContextVersion).toBe(AUTHORIZATION_CONTEXT_VERSION);
    expect(mocks.resolveTenantMembershipContext).toHaveBeenCalledWith(prisma, "actor-1", "tenant-a");
    expect(token.roleKeys).toEqual(["member"]);
    expect(token.authenticatedAt).toBe(actorToken.authenticatedAt);
  });
});
