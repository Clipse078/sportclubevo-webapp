/**
 * SCE-COMM-13 — Sponsor-domain read authorization (separate from communication send).
 */

import { prisma } from "@/lib/db/prisma";
import { PERMISSIONS } from "@/lib/permissions/permissions";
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
  const has = (key: string) => effective.tenant.includes(key);

  const [isSuperAdmin, isClubAdmin] = await Promise.all([
    isPlatformSuperAdmin(input.userId),
    isTenantClubAdmin(input.userId, input.tenantId, input.tenantKey),
  ]);

  // Keep current system-role fallback for legacy members, but never recreate
  // an explicit DENY. Direct manage grants continue to imply domain read.
  const admin = isSuperAdmin || isClubAdmin;
  const adminManage = admin && !effective.denied.has(PERMISSIONS.SPONSORING_MANAGE);
  const adminView = adminManage && !effective.denied.has(PERMISSIONS.SPONSORING_VIEW);
  const canViewSponsorData = has(PERMISSIONS.SPONSORING_VIEW) ||
    has(PERMISSIONS.SPONSORING_MANAGE) || adminView;
  const canManageSponsorData = canViewSponsorData &&
    (has(PERMISSIONS.SPONSORING_MANAGE) || adminManage);

  return {
    canViewSponsorData,
    canSelectSponsorAudience: canViewSponsorData,
    canManageSponsorData,
    canDeleteSponsorData: admin && canManageSponsorData,
  };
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
