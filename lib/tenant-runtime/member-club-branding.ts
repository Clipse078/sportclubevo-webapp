import "server-only";
import type { PrismaClient } from "@prisma/client";
import { ownAccountActiveMembershipWhere, ownAccountMembershipScope } from "@/lib/auth/active-tenant-membership";
import { isValidHexColor, isValidLogoUrl } from "./branding-validation";

type SessionUser = Parameters<typeof ownAccountMembershipScope>[0];

function color(value: string | null) {
  return value && isValidHexColor(value) ? value.trim() : null;
}

/**
 * Read-only source for the proposed mobile club response. Pass the server
 * session only. No club from the request, team role or fallback membership.
 * No route is registered and access to work or personal data is separate.
 */
export async function readMemberClubBranding(
  db: Pick<PrismaClient, "tenant">,
  user: SessionUser | null | undefined,
) {
  if (!user?.id) return { status: 401 } as const;
  const scope = ownAccountMembershipScope(user);
  if (!scope) return { status: 403 } as const;

  // One scalar projection with the live membership predicate in the same
  // statement. The account, club and exact membership must all be active.
  const club = await db.tenant.findFirst({
    where: {
      id: scope.tenantId,
      tenantMemberships: { some: ownAccountActiveMembershipWhere(scope) },
    },
    select: {
      id: true, key: true, name: true, logoUrl: true, primaryColor: true, secondaryColor: true,
    },
  });
  if (!club) return { status: 403 } as const;
  const logo = club.logoUrl?.trim();
  return {
    status: 200,
    body: {
      id: club.id, key: club.key, name: club.name,
      membership: scope.membershipId, userId: scope.userId,
      logoUrl: logo && isValidLogoUrl(logo) && !/^\/\//.test(logo) && !/[\\\s]/.test(logo) ? logo : null,
      primaryColor: color(club.primaryColor),
      secondaryColor: color(club.secondaryColor),
    },
  } as const;
}
