/**
 * SCE-COMM-13 — Sponsor-domain read authorization (separate from communication send).
 */

import { prisma } from "@/lib/db/prisma";
import { sponsorDomainCapabilities } from "@/lib/permissions/domain-access-policy";
import { readFreshRecordSources } from "@/lib/permissions/services/effective-permission-resolver";
import {
  isPlatformSuperAdmin,
  isTenantClubAdmin,
} from "@/lib/teams/team-document-auth";
import { TeamCommunicationForbiddenError } from "@/lib/communication/team/team-communication-errors";

export type SponsorAudienceAuthorization = {
  canViewSponsorData: boolean;
  canSelectSponsorAudience: boolean;
  canManageSponsorData: boolean;
  /** Administrator only; ordinary sponsoring managers cannot hard-delete records. */
  canDeleteSponsorData?: boolean;
};

export async function resolveSponsorAudienceAuthorization(input: {
  tenantId: string;
  tenantKey: string;
  userId: string;
}): Promise<SponsorAudienceAuthorization> {
  const effective = await readFreshRecordSources(prisma, input);
  if (!effective) return {
    canViewSponsorData: false, canSelectSponsorAudience: false,
    canManageSponsorData: false, canDeleteSponsorData: false,
  };
  const [isSuperAdmin, isClubAdmin] = await Promise.all([
    isPlatformSuperAdmin(input.userId),
    isTenantClubAdmin(input.userId, input.tenantId, input.tenantKey),
  ]);

  // Current system-role fallback is still subject to explicit DENY.
  return sponsorDomainCapabilities(effective, isSuperAdmin || isClubAdmin);
}

export async function requireSponsorAudienceSelect(input: {
  tenantId: string;
  tenantKey: string;
  userId: string;
}): Promise<SponsorAudienceAuthorization> {
  const auth = await resolveSponsorAudienceAuthorization(input);
  if (!auth.canSelectSponsorAudience) {
    throw new TeamCommunicationForbiddenError("SPONSOR_AUDIENCE_SELECT_DENIED");
  }
  return auth;
}
