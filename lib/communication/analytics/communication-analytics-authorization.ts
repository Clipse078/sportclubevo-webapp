import { requireCampaignSponsorScope } from "@/lib/communication/campaign/campaign-sponsor-scope";
/**
 * SCE-COMM-19 — analytics authorization (tenant-scoped, fail closed).
 */

import { prisma } from "@/lib/db/prisma";
import { resolveClubCommunicationAuthorization } from "@/lib/communication/club/club-communication-authorization";
import { resolveTeamCommunicationAuthorization } from "@/lib/communication/team/team-communication-authorization";
import { canInspectClubCommunicationEngagementDetail } from "@/lib/communication/club/club-formal-communication-service";
import { canInspectCampaignEngagementDetail } from "@/lib/communication/campaign/campaign-engagement-service";
import { canInspectTeamCommunicationEngagementDetail } from "@/lib/communication/team/team-formal-communication-service";
import {
  TeamCommunicationForbiddenError,
  TeamCommunicationNotFoundError,
} from "@/lib/communication/team/team-communication-errors";

export type CommunicationAnalyticsContext =
  | { scope: "ORGANISATION"; teamId: null }
  | { scope: "TEAM"; teamId: string };

export type CommunicationAnalyticsAccess = {
  communicationId: string;
  tenantId: string;
  context: CommunicationAnalyticsContext;
  canViewSummary: boolean;
  canViewRecipientDetail: boolean;
};

export async function resolveCommunicationAnalyticsAccess(input: {
  tenantId: string;
  tenantKey: string;
  userId: string;
  communicationId: string;
}): Promise<CommunicationAnalyticsAccess | null> {
  const row = await prisma.platformCommunication.findFirst({
    where: { id: input.communicationId, tenantId: input.tenantId },
    select: {
      id: true,
      kind: true,status:true,orchestrationMetaJson:true,audienceSpecJson:true,
      conversation: { select: { tenantId:true,contextKind: true, teamId: true,conversationKind:true,namedThreadSlug:true } },
    },
  });
  if (!row || row.conversation.tenantId!==input.tenantId) return null;

  const teamId = row.conversation.teamId;
  const isTeam = row.conversation.contextKind === "TEAM" && teamId && ["TEAM_GENERAL","TEAM_NAMED"].includes(row.conversation.conversationKind);
  const isOrganisation=row.conversation.contextKind==="ORGANISATION" && teamId===null && row.conversation.conversationKind==="ORG_GENERAL" && row.conversation.namedThreadSlug==="";
  if (!isTeam && !isOrganisation) return null;
  // Sponsor scope is independent of club/team navigation and applies to both counts and detail.
  try { await requireCampaignSponsorScope(input.tenantId,input.userId,row); } catch(error) {
    if(error instanceof TeamCommunicationForbiddenError) return null;
    throw error;
  }

  if (isTeam) {
    const teamAuth = await resolveTeamCommunicationAuthorization({
      tenantId: input.tenantId,
      tenantKey: input.tenantKey,
      userId: input.userId,
      teamId,
    });
    if (!teamAuth?.canView || ((row.status==="DRAFT" || row.status==="READY") && !teamAuth.canSend)) {
      return {
        communicationId: row.id,
        tenantId: input.tenantId,
        context: { scope: "TEAM", teamId },
        canViewSummary: false,
        canViewRecipientDetail: false,
      };
    }
    const canViewRecipientDetail = row.status==="PUBLISHED" && await canInspectTeamCommunicationEngagementDetail({
      tenantId: input.tenantId,
      teamId,
      communicationId: row.id,
      viewerUserId: input.userId,
      viewerCanSend: teamAuth.canSend,
    });
    return {
      communicationId: row.id,
      tenantId: input.tenantId,
      context: { scope: "TEAM", teamId },
      canViewSummary: true,
      canViewRecipientDetail,
    };
  }

  const clubAuth = await resolveClubCommunicationAuthorization({
    tenantId: input.tenantId,
    tenantKey: input.tenantKey,
    userId: input.userId,
  });

  if (!clubAuth.canView || ((row.status==="DRAFT" || row.status==="READY") && !clubAuth.canSend)) {
    return {
      communicationId: row.id,
      tenantId: input.tenantId,
      context: { scope: "ORGANISATION", teamId: null },
      canViewSummary: false,
      canViewRecipientDetail: false,
    };
  }

  const canViewRecipientDetail = row.status==="PUBLISHED" && !clubAuth.engagementDetailDenied && (
    row.kind === "CAMPAIGN"
      ? await canInspectCampaignEngagementDetail({
          tenantId: input.tenantId,
          campaignId: row.id,
          viewerUserId: input.userId,
          viewerCanViewEngagementDetail: clubAuth.canViewEngagementDetail,
        })
      : await canInspectClubCommunicationEngagementDetail({
          tenantId: input.tenantId,
          communicationId: row.id,
          viewerUserId: input.userId,
          viewerCanViewEngagementDetail: clubAuth.canViewEngagementDetail,
        }));

  return {
    communicationId: row.id,
    tenantId: input.tenantId,
    context: { scope: "ORGANISATION", teamId: null },
    canViewSummary: true,
    canViewRecipientDetail,
  };
}

export async function requireCommunicationAnalyticsSummary(input: {
  tenantId: string;
  tenantKey: string;
  userId: string;
  communicationId: string;
}): Promise<CommunicationAnalyticsAccess> {
  const access = await resolveCommunicationAnalyticsAccess(input);
  if (!access) throw new TeamCommunicationNotFoundError();
  if (!access.canViewSummary) throw new TeamCommunicationForbiddenError("ANALYTICS_VIEW_DENIED");
  return access;
}
