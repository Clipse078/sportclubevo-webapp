/**
 * lib/participation/authorization.ts
 *
 * TEAM-COCKPIT-03A — actor authorization for participation responses.
 *
 * Never trusts client-supplied tenantId or arbitrary personId.
 * Derives allowed person scope from authenticated user relationships.
 */

import { prisma } from "@/lib/db/prisma";
import type { ParticipationResponseSource, Prisma } from "@prisma/client";
import { ParticipationUnauthorizedError } from "./errors";
import { collectUserIdsAuthorizedToRespondForSubjectPerson } from "./subject-responder-users";
import { defaultTenantCommunicationSafeguardingPolicy, loadTenantCommunicationSafeguardingPolicy, type TenantCommunicationSafeguardingPolicyConfig } from "@/lib/communication/platform/safeguarding/tenant-safeguarding-policy";
import { isPersonMinorUnderTenantPolicy } from "@/lib/communication/platform/safeguarding/subject-age-policy";

/** Exact active account, tenant membership and canonical profile link.
 * Relationship metadata alone does not establish verified guardian authority;
 * that separate release gate must not be inferred from consent evidence.
 */
function activeResponderUserWhere(tenantId: string): Prisma.UserWhereInput {
  return {
    isActive: true,
    tenantMemberships: { some: { tenantId, isActive: true, tenant: { status: "ACTIVE" } } },
  };
}

function activeResponderPersonWhere(tenantId: string, userId?: string): Prisma.PersonWhereInput {
  return {
    tenantId,
    isActive: true,
    ...(userId === undefined ? {} : { userId }),
    user: activeResponderUserWhere(tenantId),
  };
}

/**
 * The existing tenant switch restricts proxy responses for minors. Unknown
 * age must not bypass a switched-off safeguard. This is only a restriction on
 * existing relationships; neither a policy flag nor a relationship proves
 * verified general guardian authority. That is a separate release gate.
 */
type GuardianResponsePolicy = Pick<TenantCommunicationSafeguardingPolicyConfig,
  "safeguardingEnabled" | "minorAgeThresholdYears" | "guardianResponseAuthorityEnabled">;

const guardianResponsePolicySelect = {
  safeguardingEnabled: true, minorAgeThresholdYears: true, guardianResponseAuthorityEnabled: true,
} as const;

function existingGuardianResponseAllowed(
  policy: GuardianResponsePolicy,
  dateOfBirth: Date | null,
  referenceDate: Date,
): boolean {
  if (!policy.safeguardingEnabled || policy.guardianResponseAuthorityEnabled) return true;
  if (!dateOfBirth || !Number.isFinite(dateOfBirth.getTime()) ||
    !Number.isInteger(policy.minorAgeThresholdYears) || policy.minorAgeThresholdYears <= 0) return false;
  return !isPersonMinorUnderTenantPolicy({
    dateOfBirth,
    minorAgeThresholdYears: policy.minorAgeThresholdYears,
    referenceDate,
  });
}

export type ParticipationActorContext = {
  source: ParticipationResponseSource;
  actorPersonId: string | null;
};

/**
 * One bounded actor read for both the single command and the forward list.
 * Binding the tenant policy and exact child relationships to that active
 * account read avoids the former separate actor/relationship/policy waterfall.
 */
async function loadActiveResponderScope(tenantId: string, actorUserId: string, subjectId?: string,
  db: Pick<Prisma.TransactionClient, "person"> = prisma,
) {
  const actor = await db.person.findFirst({
    where: activeResponderPersonWhere(tenantId, actorUserId),
    select: {
      id: true,
      tenant: { select: { communicationSafeguardingPolicy: { select: guardianResponsePolicySelect } } },
      guardianRelationshipsAsGuardian: {
        where: { tenantId, ...(subjectId === undefined ? {} : { childPersonId: subjectId }),
          childPerson: { tenantId, isActive: true } },
        select: { childPersonId: true, childPerson: { select: { dateOfBirth: true } } },
      },
    },
  });
  if (!actor) return null;
  const policy = actor.tenant.communicationSafeguardingPolicy ??
    defaultTenantCommunicationSafeguardingPolicy(tenantId);
  const referenceDate = new Date();
  const personIds = new Set<string>([actor.id]);
  for (const link of actor.guardianRelationshipsAsGuardian) {
    if (existingGuardianResponseAllowed(policy, link.childPerson.dateOfBirth, referenceDate)) {
      personIds.add(link.childPersonId);
    }
  }
  return { actorPersonId: actor.id, personIds };
}

export async function assertActorCanRespondForPerson(
  tenantId: string,
  actorUserId: string,
  personId: string,
  db: Pick<Prisma.TransactionClient, "person"> = prisma,
): Promise<ParticipationActorContext> {
  const scope = await loadActiveResponderScope(tenantId, actorUserId, personId, db);
  if (!scope?.personIds.has(personId)) throw new ParticipationUnauthorizedError();
  return {
    source: scope.actorPersonId === personId ? "PLAYER" : "PARENT",
    actorPersonId: scope.actorPersonId,
  };
}

/** The exact actor identity matters as well as the set of allowed subjects
 * when comparing persisted projections across account relinking. */
export async function loadAuthorizedParticipationSubjectScope(
  tenantId: string,
  actorUserId: string,
): Promise<{ actorPersonId: string; personIds: string[] } | null> {
  const scope = await loadActiveResponderScope(tenantId, actorUserId);
  return scope ? { actorPersonId: scope.actorPersonId, personIds: [...scope.personIds] } : null;
}

export async function getAuthorizedPersonIdsForUser(
  tenantId: string,
  actorUserId: string,
): Promise<string[]> {
  return (await loadAuthorizedParticipationSubjectScope(tenantId, actorUserId))?.personIds ?? [];
}

export type ActiveSubjectResponderContext = {
  personId: string;
  displayName: string;
  selfUserId: string | null;
  guardianUserIds: string[];
};

/**
 * Batched inverse of getAuthorizedPersonIdsForUser, including the existing
 * safeguarding restriction. Never project raw relationship rows to a
 * notification consumer. One subject read plus at most one policy read, with
 * no per-subject queries. Projection is not a durable delivery grant.
 */
export async function loadActiveSubjectResponderContexts(
  tenantId: string,
  subjectPersonIds: readonly string[],
  db: Pick<Prisma.TransactionClient, "person" | "tenantCommunicationSafeguardingPolicy"> = prisma,
): Promise<Map<string, ActiveSubjectResponderContext>> {
  const uniqueIds = [...new Set(subjectPersonIds)];
  if (!uniqueIds.length) return new Map();
  const people = await db.person.findMany({
    where: { id: { in: uniqueIds }, tenantId, isActive: true, tenant: { status: "ACTIVE" } },
    select: {
      id: true, firstName: true, lastName: true, displayName: true, dateOfBirth: true,
      user: { select: { id: true, isActive: true,
        tenantMemberships: { where: { tenantId, isActive: true }, select: { id: true } } } },
      guardianRelationshipsAsChild: {
        where: { tenantId, guardianPerson: activeResponderPersonWhere(tenantId) },
        select: { guardianPerson: { select: { userId: true } } },
      },
    },
  });

  const policy = people.some(person => person.guardianRelationshipsAsChild.length)
    ? await loadTenantCommunicationSafeguardingPolicy(tenantId, db)
    : null;
  const referenceDate = new Date();
  const contexts = new Map<string, ActiveSubjectResponderContext>();
  for (const person of people) {
    const selfUserId = person.user?.isActive && person.user.tenantMemberships.length > 0
      ? person.user.id : null;
    const allowedLinks = policy && existingGuardianResponseAllowed(policy, person.dateOfBirth, referenceDate)
      ? person.guardianRelationshipsAsChild : [];
    const userIds = collectUserIdsAuthorizedToRespondForSubjectPerson({
      userId: selfUserId,
      guardianRelationshipsAsChild: allowedLinks,
    });
    contexts.set(person.id, {
      personId: person.id,
      displayName: person.displayName?.trim() || `${person.firstName} ${person.lastName}`.trim(),
      selfUserId,
      guardianUserIds: userIds.filter(id => id !== selfUserId),
    });
  }
  return contexts;
}

export async function getUserIdsAuthorizedToRespondForPerson(
  tenantId: string,
  personId: string,
): Promise<string[]> {
  const context = (await loadActiveSubjectResponderContexts(tenantId, [personId])).get(personId);
  if (!context) return [];
  return context.selfUserId
    ? [context.selfUserId, ...context.guardianUserIds]
    : context.guardianUserIds;
}
