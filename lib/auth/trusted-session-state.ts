import { randomBytes } from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import type { JWT } from "next-auth/jwt";
import {
  actorHasImpersonateTenantPermission,
  assertCanImpersonateTenantMember,
} from "@/lib/admin/users/tenant-impersonation";
import {
  resolveSessionPermissionKeys,
  resolveSessionRoleKeys,
  resolveSessionUserForTenant,
  resolveTenantMembershipContext,
} from "@/lib/auth/session-context";

export type SessionUserShape = {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  roleKeys: string[];
  permissionKeys: string[];
  isImpersonating: boolean;
  actorUserId?: string;
  actorEmail?: string;
  actorName?: string;
  effectiveUserId: string;
  activeTenantId: string | null;
  activeMembershipId: string | null;
  availableTenants: { id: string; key: string; name: string }[];
};

type TrustedSessionUpdateIntent =
  | { kind: "start-impersonation"; actorUserId: string; targetUserId: string }
  | { kind: "stop-impersonation"; actorUserId: string }
  | { kind: "refresh-effective-user"; actorUserId: string };

type PendingIntent = {
  expiresAt: number;
  intent: TrustedSessionUpdateIntent;
};

const TRUSTED_UPDATE_FIELD = "__sceTrustedSessionUpdate";
const INTENT_TTL_MS = 30_000;
export const AUTHORIZATION_CONTEXT_VERSION = 2;
// Cached JWT fields guide presentation, not authorization. Existing live server
// checks still apply immediately, even during this bounded age.
export const AUTHORIZATION_CONTEXT_MAX_AGE_MS = 60_000;
const pendingIntents = new Map<string, PendingIntent>();

type ActorSecurityState = {
  isActive: boolean;
  passwordChangedAt: Date | null;
};

/**
 * Resolve the original authentication time without trusting update payloads.
 *
 * New sessions receive `authenticatedAt` at credential sign-in. For a legacy
 * encrypted Auth.js token, its signed `iat` is accepted once and promoted to
 * `authenticatedAt`. Auth.js rewrites `iat` during normal refresh, so it must
 * never replace an already-present dedicated timestamp.
 */
export function resolveOriginalAuthenticationTime(token: JWT): number | null {
  if (token.authenticatedAt !== undefined) {
    return typeof token.authenticatedAt === "number" &&
      Number.isSafeInteger(token.authenticatedAt) &&
      token.authenticatedAt > 0
      ? token.authenticatedAt
      : null;
  }

  return typeof token.iat === "number" &&
    Number.isSafeInteger(token.iat) &&
    token.iat > 0
    ? token.iat * 1000
    : null;
}

export function isActorSessionCurrent(
  actor: ActorSecurityState | null,
  authenticatedAt: number | null,
): boolean {
  if (!actor?.isActive || authenticatedAt === null) return false;
  if (!actor.passwordChangedAt) return true;
  return authenticatedAt >= actor.passwordChangedAt.getTime();
}

async function loadActorSecurityState(
  prisma: PrismaClient,
  actorUserId: string,
): Promise<ActorSecurityState | null> {
  return prisma.user.findUnique({
    where: { id: actorUserId },
    select: { isActive: true, passwordChangedAt: true },
  });
}

/**
 * Existing impersonation is a delegated session, not a permanent grant.
 * Re-authorize the original actor and the target against the pinned club
 * on every callback, including a trusted start or explicit session refresh.
 * Never hydrate a new target if the actor loses the impersonation right.
 */
async function readLiveImpersonationTarget(
  prisma: PrismaClient,
  actorUserId: string,
  targetUserId: string,
  tenantId: string,
) {
  if (!actorUserId || !targetUserId || !tenantId || actorUserId === targetUserId) return null;
  if (!await actorHasImpersonateTenantPermission(actorUserId, tenantId, prisma)) return null;
  const gate = await assertCanImpersonateTenantMember({
    actorUserId, actorTenantId: tenantId, targetUserId,
  }, prisma);
  if (!gate.ok) return null;
  const target = await resolveSessionUserForTenant(prisma, targetUserId, tenantId);
  if (!target || target.id !== targetUserId || target.activeTenantId !== tenantId ||
      !target.activeMembershipId) return null;
  return target;
}

function removeExpiredIntents(now = Date.now()) {
  for (const [capability, pending] of pendingIntents) {
    if (pending.expiresAt <= now) pendingIntents.delete(capability);
  }
}

/**
 * Creates a one-use, process-local capability for the immediately nested
 * Auth.js unstable_update() call. Only the random capability crosses the
 * Auth.js JSON boundary; its authorization-bearing intent remains server-side.
 */
export function issueTrustedSessionUpdateIntent(intent: TrustedSessionUpdateIntent): string {
  removeExpiredIntents();
  const capability = randomBytes(32).toString("base64url");
  pendingIntents.set(capability, {
    expiresAt: Date.now() + INTENT_TTL_MS,
    intent,
  });
  return capability;
}

export function revokeTrustedSessionUpdateIntent(capability: string) {
  pendingIntents.delete(capability);
}

function consumeTrustedSessionUpdateIntent(
  capability: unknown,
  canonicalActorUserId: string,
): TrustedSessionUpdateIntent | null {
  if (typeof capability !== "string") return null;

  const pending = pendingIntents.get(capability);
  pendingIntents.delete(capability);

  if (
    !pending ||
    pending.expiresAt <= Date.now() ||
    pending.intent.actorUserId !== canonicalActorUserId
  ) {
    return null;
  }

  return pending.intent;
}

export function trustedUpdatePayload(capability: string): Record<string, string> {
  return { [TRUSTED_UPDATE_FIELD]: capability };
}

function trustedCapabilityFromSession(session: unknown): unknown {
  if (!session || typeof session !== "object") return undefined;
  return (session as Record<string, unknown>)[TRUSTED_UPDATE_FIELD];
}

export async function loadLiveSessionUser(
  prisma: PrismaClient,
  userId: string,
  preferredTenantId?: string | null,
): Promise<SessionUserShape | null> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      email: true,
      firstName: true,
      lastName: true,
      isActive: true,
    },
  });

  if (!user?.isActive) return null;

  const tenantContext = await resolveTenantMembershipContext(prisma, user.id, preferredTenantId);
  const [permissionKeys, roleKeys] = await Promise.all([
    resolveSessionPermissionKeys(prisma, user.id, tenantContext.activeTenantId),
    resolveSessionRoleKeys(prisma, user.id, tenantContext.activeTenantId),
  ]);

  return {
    id: user.id,
    email: user.email,
    firstName: user.firstName,
    lastName: user.lastName,
    roleKeys,
    permissionKeys,
    isImpersonating: false,
    effectiveUserId: user.id,
    activeTenantId: tenantContext.activeTenantId,
    activeMembershipId: tenantContext.activeMembershipId,
    availableTenants: tenantContext.availableTenants,
  };
}

function normalizeLoginUser(value: Partial<SessionUserShape>): SessionUserShape {
  const id = String(value.id ?? "");
  return {
    id,
    email: String(value.email ?? ""),
    firstName: String(value.firstName ?? ""),
    lastName: String(value.lastName ?? ""),
    roleKeys: Array.isArray(value.roleKeys) ? value.roleKeys.map(String) : [],
    permissionKeys: Array.isArray(value.permissionKeys)
      ? value.permissionKeys.map(String)
      : [],
    isImpersonating: false,
    effectiveUserId: id,
    activeTenantId: typeof value.activeTenantId === "string" ? value.activeTenantId : null,
    activeMembershipId:
      typeof value.activeMembershipId === "string" ? value.activeMembershipId : null,
    availableTenants: Array.isArray(value.availableTenants)
      ? value.availableTenants
      : [],
  };
}

function applyEffectiveUserState(
  token: JWT,
  state: SessionUserShape,
  isImpersonating: boolean,
) {
  token.id = state.id;
  token.email = state.email;
  token.firstName = state.firstName;
  token.lastName = state.lastName;
  token.roleKeys = state.roleKeys;
  token.permissionKeys = state.permissionKeys;
  token.isImpersonating = isImpersonating;
  token.effectiveUserId = state.id;
  token.activeTenantId = state.activeTenantId;
  token.activeMembershipId = state.activeMembershipId;
  token.availableTenants = state.availableTenants;
}

type JwtUpdateInput = {
  token: JWT;
  user?: unknown;
  trigger?: "signIn" | "signUp" | "update";
  session?: unknown;
};

export async function applyTrustedJwtState(
  { token, user, trigger, session }: JwtUpdateInput,
  prisma: PrismaClient,
): Promise<JWT | null> {
  if (user) {
    const loginUser = normalizeLoginUser(user as Partial<SessionUserShape>);
    const canonicalActorUserId =
      typeof token.sub === "string" && token.sub ? token.sub : loginUser.id;

    if (!canonicalActorUserId) return null;

    token.sub = canonicalActorUserId;
    token.actorUserId = canonicalActorUserId;
    token.authenticatedAt = Date.now();
    token.actorEmail = loginUser.email;
    token.actorName =
      `${loginUser.firstName} ${loginUser.lastName}`.trim() || loginUser.email;
    applyEffectiveUserState(token, loginUser, false);
    token.authorizationContextVersion = AUTHORIZATION_CONTEXT_VERSION;
    token.authorizationContextRefreshedAt = Date.now();
    return token;
  }

  const canonicalActorUserId =
    typeof token.sub === "string" && token.sub ? token.sub : null;

  if (!canonicalActorUserId) return null;

  // The signed JWT subject is the canonical actor. Never accept actor identity
  // from update data, and repair the redundant display field on every callback.
  token.actorUserId = canonicalActorUserId;

  const authenticatedAt = resolveOriginalAuthenticationTime(token);
  const actorSecurityState = await loadActorSecurityState(
    prisma,
    canonicalActorUserId,
  );
  if (
    authenticatedAt === null ||
    !isActorSessionCurrent(actorSecurityState, authenticatedAt)
  ) {
    return null;
  }

  // Migration compatibility for encrypted tokens issued before this field
  // existed. This is derived only from the signed token, never update data.
  if (token.authenticatedAt === undefined) {
    token.authenticatedAt = authenticatedAt;
  }

  // Tokens issued before this trust boundary existed may contain client-forged
  // authorization fields. Rebuild them as the canonical actor before use.
  if (
    token.authorizationContextVersion !== AUTHORIZATION_CONTEXT_VERSION
  ) {
    // Version 1 established the trusted update boundary. Preserve its normal
    // selected tenant only if it is still a live membership; older untrusted
    // context and previous impersonation are rebuilt from the actor alone.
    const preferred = token.authorizationContextVersion === 1 && !token.isImpersonating
      ? token.activeTenantId : undefined;
    const actor = await loadLiveSessionUser(prisma, canonicalActorUserId, preferred);
    if (!actor) return null;
    token.actorEmail = actor.email;
    token.actorName = `${actor.firstName} ${actor.lastName}`.trim() || actor.email;
    applyEffectiveUserState(token, actor, false);
    token.authorizationContextVersion = AUTHORIZATION_CONTEXT_VERSION;
    token.authorizationContextRefreshedAt = Date.now();
  }

  if (trigger === "update" && canonicalActorUserId) {
    const intent = consumeTrustedSessionUpdateIntent(
      trustedCapabilityFromSession(session),
      canonicalActorUserId,
    );

    // Generic client update() calls have no server-issued one-use capability.
    if (intent) {
      if (intent.kind === "start-impersonation") {
        if (token.isImpersonating) return token;
        const pinnedTenantId =
          typeof token.activeTenantId === "string" ? token.activeTenantId : null;
        const actorAvailableTenants = Array.isArray(token.availableTenants)
          ? token.availableTenants
          : [];
        if (!pinnedTenantId) return token;

        const target = await readLiveImpersonationTarget(
          prisma, canonicalActorUserId, intent.targetUserId, pinnedTenantId,
        );
        if (!target) return token;

        token.id = target.id;
        token.email = target.email;
        token.firstName = target.firstName;
        token.lastName = target.lastName;
        token.roleKeys = target.roleKeys;
        token.permissionKeys = target.permissionKeys;
        token.isImpersonating = true;
        token.effectiveUserId = target.id;
        token.activeTenantId = pinnedTenantId;
        token.activeMembershipId = target.activeMembershipId;
        token.availableTenants = actorAvailableTenants;
        return token;
      }

      if (intent.kind === "stop-impersonation") {
        if (!token.isImpersonating) return token;
        const actor = await loadLiveSessionUser(prisma, canonicalActorUserId);
        if (!actor) return null;
        token.actorEmail = actor.email;
        token.actorName =
          `${actor.firstName} ${actor.lastName}`.trim() || actor.email;
        applyEffectiveUserState(token, actor, false);
        token.authorizationContextRefreshedAt = Date.now();
        return token;
      }

      const effectiveUserId =
        typeof token.effectiveUserId === "string" && token.effectiveUserId
          ? token.effectiveUserId
          : typeof token.id === "string"
            ? token.id
            : "";

      if (token.isImpersonating) {
        const pinnedTenantId =
          typeof token.activeTenantId === "string" ? token.activeTenantId : "";
        const liveEffective =
          effectiveUserId && pinnedTenantId
            ? await readLiveImpersonationTarget(
                prisma, canonicalActorUserId, effectiveUserId, pinnedTenantId,
              )
            : null;
        if (!liveEffective) return null;
        token.id = liveEffective.id;
        token.email = liveEffective.email;
        token.firstName = liveEffective.firstName;
        token.lastName = liveEffective.lastName;
        token.roleKeys = liveEffective.roleKeys;
        token.permissionKeys = liveEffective.permissionKeys;
        token.effectiveUserId = liveEffective.id;
        token.activeTenantId = pinnedTenantId;
        token.activeMembershipId = liveEffective.activeMembershipId;
        return token;
      }

      const effectiveUser = await loadLiveSessionUser(prisma, canonicalActorUserId, token.activeTenantId);
      if (!effectiveUser) return null;

      token.actorEmail = effectiveUser.email;
      token.actorName =
        `${effectiveUser.firstName} ${effectiveUser.lastName}`.trim() ||
        effectiveUser.email;
      applyEffectiveUserState(token, effectiveUser, false);
      token.authorizationContextRefreshedAt = Date.now();
      return token;
    }
  }

  if (token.isImpersonating) {
    const effectiveUserId =
      typeof token.effectiveUserId === "string" ? token.effectiveUserId : "";
    const pinnedTenantId =
      typeof token.activeTenantId === "string" ? token.activeTenantId : "";
    const liveEffective =
      effectiveUserId && pinnedTenantId
        ? await readLiveImpersonationTarget(
            prisma, canonicalActorUserId, effectiveUserId, pinnedTenantId,
          )
        : null;
    if (!liveEffective) {
      return null;
    }
    token.id = liveEffective.id;
    token.email = liveEffective.email;
    token.firstName = liveEffective.firstName;
    token.lastName = liveEffective.lastName;
    token.roleKeys = liveEffective.roleKeys;
    token.permissionKeys = liveEffective.permissionKeys;
    token.effectiveUserId = liveEffective.id;
    token.activeTenantId = pinnedTenantId;
    token.activeMembershipId = liveEffective.activeMembershipId;
  } else {
    const now = Date.now();
    const refreshedAt = token.authorizationContextRefreshedAt;
    if (typeof refreshedAt !== "number" || !Number.isFinite(refreshedAt) ||
        refreshedAt > now || now - refreshedAt >= AUTHORIZATION_CONTEXT_MAX_AGE_MS) {
      const actor = await loadLiveSessionUser(prisma, canonicalActorUserId, token.activeTenantId);
      if (!actor) return null;
      token.actorEmail = actor.email;
      token.actorName = `${actor.firstName} ${actor.lastName}`.trim() || actor.email;
      applyEffectiveUserState(token, actor, false);
      token.authorizationContextRefreshedAt = now;
    }
  }

  return token;
}

export function applyTokenToSessionUser<T extends { user?: unknown }>(
  session: T,
  token: JWT,
): T {
  if (!session.user || typeof session.user !== "object") return session;
  const sessionUser = session.user as Record<string, unknown>;

  sessionUser.id = String(token.id ?? "");
  sessionUser.email = String(token.email ?? "");
  sessionUser.firstName = String(token.firstName ?? "");
  sessionUser.lastName = String(token.lastName ?? "");
  sessionUser.roleKeys = Array.isArray(token.roleKeys) ? token.roleKeys.map(String) : [];
  sessionUser.permissionKeys = Array.isArray(token.permissionKeys)
    ? token.permissionKeys.map(String)
    : [];
  sessionUser.isImpersonating = Boolean(token.isImpersonating);
  sessionUser.actorUserId =
    typeof token.sub === "string" ? token.sub : undefined;
  sessionUser.actorEmail =
    typeof token.actorEmail === "string" ? token.actorEmail : undefined;
  sessionUser.actorName =
    typeof token.actorName === "string" ? token.actorName : undefined;
  sessionUser.effectiveUserId =
    typeof token.effectiveUserId === "string"
      ? token.effectiveUserId
      : sessionUser.id;
  sessionUser.activeTenantId =
    typeof token.activeTenantId === "string" ? token.activeTenantId : null;
  sessionUser.activeMembershipId =
    typeof token.activeMembershipId === "string" ? token.activeMembershipId : null;
  sessionUser.availableTenants = Array.isArray(token.availableTenants)
    ? token.availableTenants
    : [];

  return session;
}
