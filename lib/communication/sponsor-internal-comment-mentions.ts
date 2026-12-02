/**
 * Sponsor organisation internal comments — @mention eligibility (typeahead + submit).
 */

import { prisma } from "@/lib/db/prisma";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { createEffectivePermissionResolver } from "@/lib/permissions/services/effective-permission-resolver";
import {
  isPlatformSuperAdmin,
  isTenantClubAdmin,
} from "@/lib/teams/team-document-auth";
import { filterCoordinatorsBySearch } from "@/lib/registrations/coordinator-search";
import type { AssignableUser } from "@/lib/registrations/workflow-types";
import { CommunicationServiceError } from "@/lib/communication/errors";

const SPONSOR_MENTION_PERMISSION_KEYS = [
  PERMISSIONS.SPONSORING_VIEW,
  PERMISSIONS.SPONSORING_MANAGE,
] as const;

function toMentionCandidateDisplay(user: {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  person: {
    firstName: string;
    lastName: string;
    displayName: string | null;
  } | null;
}): AssignableUser {
  if (user.person?.displayName?.trim()) {
    const parts = user.person.displayName.trim().split(/\s+/);
    const firstName = parts[0] ?? user.person.firstName;
    const lastName = parts.length > 1 ? parts.slice(1).join(" ") : user.person.lastName;
    return { id: user.id, firstName, lastName, email: user.email };
  }

  if (user.person) {
    return {
      id: user.id,
      firstName: user.person.firstName,
      lastName: user.person.lastName,
      email: user.email,
    };
  }

  return {
    id: user.id,
    firstName: user.firstName,
    lastName: user.lastName,
    email: user.email,
  };
}

export async function canUserViewSponsorInternalComments(input: {
  tenantId: string;
  tenantKey: string;
  userId: string;
}): Promise<boolean> {
  const [isSuperAdmin, isClubAdmin] = await Promise.all([
    isPlatformSuperAdmin(input.userId),
    isTenantClubAdmin(input.userId, input.tenantId, input.tenantKey),
  ]);
  if (isSuperAdmin || isClubAdmin) {
    return true;
  }

  const resolver = createEffectivePermissionResolver(prisma);
  const { tenant: tenantPermissions } = await resolver.getEffectivePermissions({
    userId: input.userId,
    tenantId: input.tenantId,
  });

  return (
    tenantPermissions.includes(PERMISSIONS.SPONSORING_VIEW) ||
    tenantPermissions.includes(PERMISSIONS.SPONSORING_MANAGE)
  );
}

export async function listSponsorInternalCommentMentionCandidates(
  tenantId: string,
  tenantKey: string,
  query = "",
): Promise<AssignableUser[]> {
  const memberships = await prisma.tenantMembership.findMany({
    where: {
      tenantId,
      isActive: true,
      tenant: { status: "ACTIVE", key: tenantKey },
      user: {
        isActive: true,
        userRoles: {
          some: {
            tenantId,
            role: {
              scope: "TENANT",
              tenantId,
              isArchived: false,
              rolePermissions: {
                some: {
                  permission: {
                    key: { in: [...SPONSOR_MENTION_PERMISSION_KEYS] },
                    scope: "TENANT",
                  },
                },
              },
            },
          },
        },
      },
    },
    select: {
      userId: true,
      user: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
          email: true,
          person: {
            where: { tenantId },
            select: {
              firstName: true,
              lastName: true,
              displayName: true,
            },
          },
        },
      },
    },
    orderBy: [{ user: { lastName: "asc" } }, { user: { firstName: "asc" } }],
  });

  const seen = new Set<string>();
  const candidates: AssignableUser[] = [];

  for (const membership of memberships) {
    if (seen.has(membership.userId)) continue;
    seen.add(membership.userId);
    candidates.push(toMentionCandidateDisplay(membership.user));
  }

  const tenantAdmins = await prisma.tenantMembership.findMany({
    where: { tenantId, isActive: true },
    select: { userId: true },
  });

  for (const { userId } of tenantAdmins) {
    if (seen.has(userId)) continue;
    const canView = await canUserViewSponsorInternalComments({ tenantId, tenantKey, userId });
    if (!canView) continue;
    const user = await prisma.user.findFirst({
      where: { id: userId, isActive: true },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        email: true,
        person: {
          where: { tenantId },
          select: { firstName: true, lastName: true, displayName: true },
        },
      },
    });
    if (!user) continue;
    seen.add(userId);
    candidates.push(toMentionCandidateDisplay(user));
  }

  const trimmedQuery = query.trim();
  if (trimmedQuery.length < 1) {
    return candidates.slice(0, 12);
  }

  if (trimmedQuery.length < 2) {
    return candidates
      .filter((user) => {
        const haystack = `${user.firstName} ${user.lastName} ${user.email}`.toLowerCase();
        return haystack.includes(trimmedQuery.toLowerCase());
      })
      .slice(0, 12);
  }

  return filterCoordinatorsBySearch(candidates, trimmedQuery, 12);
}

export async function assertSponsorEligibleMentionUserIds(input: {
  tenantId: string;
  tenantKey: string;
  mentionedUserIds: string[];
}): Promise<string[]> {
  const unique = [...new Set(input.mentionedUserIds.map((id) => id.trim()).filter(Boolean))];
  if (unique.length === 0) {
    return [];
  }

  const rejected: string[] = [];
  for (const userId of unique) {
    const allowed = await canUserViewSponsorInternalComments({
      tenantId: input.tenantId,
      tenantKey: input.tenantKey,
      userId,
    });
    if (!allowed) {
      rejected.push(userId);
    }
  }

  if (rejected.length > 0) {
    throw new CommunicationServiceError(
      "MENTION_FORBIDDEN",
      "Erwähnte Benutzer sind für diesen Sponsor in diesem Mandanten nicht berechtigt.",
    );
  }

  return unique;
}