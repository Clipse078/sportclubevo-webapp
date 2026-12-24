/**
 * lib/communication/mention-candidates.ts
 *
 * COMM-01B: Tenant-scoped @mention candidate search.
 *
 * Eligibility: active User + active TenantMembership in the same tenant.
 * Uses registrations.view / registrations.edit visibility (temporary mapping
 * until dedicated communication permissions exist).
 */

import { prisma } from "@/lib/db/prisma";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { requireTenant } from "@/lib/tenants/require-tenant";
import { matchesCoordinatorSearch } from "@/lib/registrations/coordinator-search";
import type { AssignableUser } from "@/lib/registrations/workflow-types";
import type { CommunicationTargetType } from "@prisma/client";
import { canUserAccessPersonInternalComments } from "@/lib/communication/person-internal-comment-access";
import { listSponsorInternalCommentMentionCandidates } from "@/lib/communication/sponsor-internal-comment-mentions";

const MENTION_PERMISSION_KEYS = [
  PERMISSIONS.REGISTRATIONS_VIEW,
  PERMISSIONS.REGISTRATIONS_EDIT,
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

export async function listMentionCandidatesForTenant(
  scope: string | { id: string; key: string },
  query = "",
  options?: { targetType?: CommunicationTargetType; targetId?: string },
): Promise<AssignableUser[]> {
  const tenant = typeof scope === "string" ? await requireTenant(scope) : scope;

  if (options?.targetType === "SPONSOR_ORGANISATION") {
    return listSponsorInternalCommentMentionCandidates(tenant.id, tenant.key, query);
  }

  const personInternal = options?.targetType === "PERSON";
  const q = query.trim().toLowerCase().slice(0, 100);
  // Only prefilter on the first token. Full names can span two fields and the
  // displayed club identity takes precedence over account details.
  const token = q.split(/\s+/, 1)[0].replace(/[\\%_]/g, "\\$&");
  const term = token ? { contains: token, mode: "insensitive" as const } : null;
  const limit = 12;
  const take = term ? 60 : limit;
  const candidates: AssignableUser[] = [];
  const seen = new Set<string>();
  for (let skip = 0; ; skip += take) {
    const memberships = await prisma.tenantMembership.findMany({
      take,
      skip,
      where: {
        tenantId: tenant.id,
        isActive: true,
        tenant: { status: "ACTIVE" },
        user: {
          isActive: true,
          ...(term ? {
            OR: [
              { firstName: term }, { lastName: term }, { email: term },
              { person: { is: { tenantId: tenant.id, OR: [
                { firstName: term }, { lastName: term }, { displayName: term },
              ] } } },
            ],
          } : {}),
          userRoles: {
            some: {
              tenantId: tenant.id,
              role: {
                scope: "TENANT",
                tenantId: tenant.id,
                isArchived: false,
                rolePermissions: {
                  some: {
                    permission: {
                      key: { in: personInternal ? [PERMISSIONS.PEOPLE_VIEW, PERMISSIONS.PEOPLE_MANAGE] : [...MENTION_PERMISSION_KEYS] },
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
        user: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
            person: {
              where: { tenantId: tenant.id },
              select: {
                firstName: true,
                lastName: true,
                displayName: true,
              },
            },
          },
        },
      },
      orderBy: [{ user: { lastName: "asc" } }, { user: { firstName: "asc" } }, { userId: "asc" }],
    });
    const allowed = personInternal ? new Set((await Promise.all(memberships.map(async ({ user }) => (await canUserAccessPersonInternalComments(tenant.id, user.id)) ? user.id : null))).filter(Boolean)) : null;
    for (const { user } of memberships) {
      if (allowed && !allowed.has(user.id)) continue;
      if (seen.has(user.id)) continue;
      seen.add(user.id);
      const person = toMentionCandidateDisplay(user);
      if (q.length === 1 && ![person.firstName, person.lastName, person.email].some(field => field.toLowerCase().includes(q))) continue;
      if (q.length > 1 && !matchesCoordinatorSearch(person, q)) continue;
      candidates.push(person);
      if (candidates.length === limit) return candidates;
    }
    if (memberships.length < take || (personInternal && skip + take >= 60)) return candidates;
  }
}
