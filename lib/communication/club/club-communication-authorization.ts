/**
 * SCE-COMM-11 — Club communication authorization (separate from Zielgruppe membership).
 */

import { prisma } from "@/lib/db/prisma";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { readFreshRecordSources } from "@/lib/permissions/services/effective-permission-resolver";
import {
  isPlatformSuperAdmin,
  isTenantClubAdmin,
} from "@/lib/teams/team-document-auth";
import { TeamCommunicationForbiddenError } from "@/lib/communication/team/team-communication-errors";

export type ClubCommunicationAuthorization = {
  tenantId: string;
  tenantKey: string;
  userId: string;
  canView: boolean;
  canSend: boolean;
  canViewEngagementDetail: boolean;
  engagementDetailDenied: boolean;
  canManageDrafts: boolean;
};

export async function resolveClubCommunicationAuthorization(input: {
  tenantId: string;
  tenantKey: string;
  userId: string;
}): Promise<ClubCommunicationAuthorization> {
  const effective = await readFreshRecordSources(prisma, input);
  if (!effective) return {
    ...input, canView: false, canSend: false,
    canViewEngagementDetail: false, engagementDetailDenied: true, canManageDrafts: false,
  };
  const has = (key: string) => effective.tenant.includes(key);

  const [isSuperAdmin, isClubAdmin] = await Promise.all([
    isPlatformSuperAdmin(input.userId),
    isTenantClubAdmin(input.userId, input.tenantId, input.tenantKey),
  ]);

  const admin = isSuperAdmin || isClubAdmin;
  const adminSend = admin && !effective.denied.has(PERMISSIONS.COMMUNICATION_CLUB_SEND);
  const adminView = admin && !effective.denied.has(PERMISSIONS.COMMUNICATION_CLUB_VIEW);
  const hasSend = has(PERMISSIONS.COMMUNICATION_CLUB_SEND);
  const canView = has(PERMISSIONS.COMMUNICATION_CLUB_VIEW) || hasSend ||
    has(PERMISSIONS.COMMUNICATION_ZIELGRUPPEN_MANAGE) || adminView;
  const canSend = canView && (hasSend || adminSend);

  // Person-level engagement is sensitive. An explicit DENY cannot be restored
  // by a broad sender privilege or an administrator fallback.
  const engagementDetailDenied = effective.denied.has(PERMISSIONS.COMMUNICATION_CLUB_ENGAGEMENT_DETAIL);
  const canViewEngagementDetail = !engagementDetailDenied &&
    (has(PERMISSIONS.COMMUNICATION_CLUB_ENGAGEMENT_DETAIL) || canSend);

  const canManageDrafts = canSend;

  return {
    tenantId: input.tenantId,
    tenantKey: input.tenantKey,
    userId: input.userId,
    canView,
    canSend,
    canViewEngagementDetail,
    engagementDetailDenied,
    canManageDrafts,
  };
}

export async function requireClubCommunicationView(input: {
  tenantId: string;
  tenantKey: string;
  userId: string;
}): Promise<ClubCommunicationAuthorization> {
  const auth = await resolveClubCommunicationAuthorization(input);
  if (!auth.canView) {
    throw new TeamCommunicationForbiddenError("CLUB_COMMUNICATION_VIEW_DENIED");
  }
  return auth;
}

export async function requireClubCommunicationSend(input: {
  tenantId: string;
  tenantKey: string;
  userId: string;
}): Promise<ClubCommunicationAuthorization> {
  const auth = await resolveClubCommunicationAuthorization(input);
  if (!auth.canSend) {
    throw new TeamCommunicationForbiddenError("CLUB_COMMUNICATION_SEND_DENIED");
  }
  return auth;
}

export async function requireClubCommunicationEngagementDetail(input: {
  tenantId: string;
  tenantKey: string;
  userId: string;
}): Promise<ClubCommunicationAuthorization> {
  const auth = await resolveClubCommunicationAuthorization(input);
  if (!auth.canViewEngagementDetail) {
    throw new TeamCommunicationForbiddenError("CLUB_COMMUNICATION_ENGAGEMENT_DETAIL_DENIED");
  }
  return auth;
}
