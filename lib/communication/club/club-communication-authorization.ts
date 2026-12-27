/**
 * SCE-COMM-11 — Club communication authorization (separate from Zielgruppe membership).
 */

import { prisma } from "@/lib/db/prisma";
import { clubDomainCapabilities } from "@/lib/permissions/domain-access-policy";
import { readFreshRecordSources } from "@/lib/permissions/services/effective-permission-resolver";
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


  return { ...input, ...clubDomainCapabilities(effective, effective.legacyDomainAdmin) };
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
