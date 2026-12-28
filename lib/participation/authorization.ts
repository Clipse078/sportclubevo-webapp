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
import { loadTenantCommunicationSafeguardingPolicy } from "@/lib/communication/platform/safeguarding/tenant-safeguarding-policy";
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

export type ParticipationActorContext = {
  source: ParticipationResponseSource;
  actorPersonId: string | null;
};

/**
 * Resolves whether an authenticated user may respond for a given player.
 * Fails closed when no valid player/parent relationship exists.
 */
export async function assertActorCanRespondForPerson(
  tenantId: string,
  actorUserId: string,
  personId: string,
): Promise<ParticipationActorContext> {
  const actorPerson = await prisma.person.findFirst({
    where: activeResponderPersonWhere(tenantId, actorUserId),
    select: { id: true },
  });

  if (actorPerson?.id === personId) {
    return { source: "PLAYER", actorPersonId: actorPerson.id };
  }

  if (actorPerson) {
    const guardianLink = await prisma.guardianRelationship.findFirst({
      where: {
        tenantId,
        childPersonId: personId,
        guardianPersonId: actorPerson.id,
        guardianPerson: activeResponderPersonWhere(tenantId, actorUserId),
        childPerson: { tenantId, isActive: true },
      },
      select: { childPerson: { select: { dateOfBirth: true } } },
    });

    if (guardianLink) {
      const child = guardianLink.childPerson;
      const policy = await loadTenantCommunicationSafeguardingPolicy(tenantId);
      const isMinor =
        policy.safeguardingEnabled &&
        isPersonMinorUnderTenantPolicy({
          dateOfBirth: child.dateOfBirth,
          minorAgeThresholdYears: policy.minorAgeThresholdYears,
          referenceDate: new Date(),
        });
      if (isMinor && !policy.guardianResponseAuthorityEnabled) {
        throw new ParticipationUnauthorizedError();
      }
      return { source: "PARENT", actorPersonId: actorPerson.id };
    }
  }

  throw new ParticipationUnauthorizedError();
}

/**
 * Returns person IDs the authenticated user may respond for (self + guardian children).
 */
export async function getAuthorizedPersonIdsForUser(
  tenantId: string,
  actorUserId: string,
): Promise<string[]> {
  const actorPerson = await prisma.person.findFirst({
    where: activeResponderPersonWhere(tenantId, actorUserId),
    select: { id: true },
  });

  if (!actorPerson) {
    return [];
  }

  const guardianChildren = await prisma.guardianRelationship.findMany({
    where: {
      tenantId,
      guardianPersonId: actorPerson.id,
      guardianPerson: activeResponderPersonWhere(tenantId, actorUserId),
      childPerson: { tenantId, isActive: true },
    },
    select: { childPersonId: true },
  });

  const personIds = new Set<string>([actorPerson.id]);
  for (const link of guardianChildren) {
    personIds.add(link.childPersonId);
  }

  return [...personIds];
}

/**
 * Inverse of getAuthorizedPersonIdsForUser — users who may respond for a player (self + guardians).
 */
export async function getUserIdsAuthorizedToRespondForPerson(
  tenantId: string,
  personId: string,
): Promise<string[]> {
  const person = await prisma.person.findFirst({
    where: { id: personId, tenantId, isActive: true, tenant: { status: "ACTIVE" } },
    select: {
      user: { select: { id: true, isActive: true,
        tenantMemberships: { where: { tenantId, isActive: true }, select: { id: true } } } },
      guardianRelationshipsAsChild: {
        where: { tenantId, guardianPerson: activeResponderPersonWhere(tenantId) },
        select: { guardianPerson: { select: { userId: true } } },
      },
    },
  });

  if (!person) return [];

  return collectUserIdsAuthorizedToRespondForSubjectPerson({
    userId: person.user?.isActive && person.user.tenantMemberships.length > 0 ? person.user.id : null,
    guardianRelationshipsAsChild: person.guardianRelationshipsAsChild,
  });
}
