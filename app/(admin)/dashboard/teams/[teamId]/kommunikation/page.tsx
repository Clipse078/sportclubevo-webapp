import TeamChatView from "@/components/admin/teams/communication/TeamChatView";
import {
  getTeamChatUnreadCount,
  listTeamChatMessages,
} from "@/lib/communication/team/team-chat-service";
import { requireTeamCommunicationPageAccess } from "@/lib/communication/team/require-team-communication-access";
import {
  canInspectTeamCommunicationEngagementDetail,
  getTeamCommunicationEngagementSummary,
} from "@/lib/communication/team/team-formal-communication-service";
import { resolvePersonIdForUser, resolveTeamDocumentAccess } from "@/lib/teams/team-document-auth";
import { auth } from "@/auth";
import { prisma } from "@/lib/db/prisma";
import { currentTeamSeasonWhere } from "@/lib/teams/current-season";
import { communicationIsDraftOnly } from "@/lib/communication/acceptance-draft-policy";
import { listTeamWorkspaceDrafts } from "@/lib/communication/team/team-workspace-draft-service";
import type { TeamCommunicationWorkspaceData } from "@/lib/communication/team/team-workspace-draft-types";
import type { TeamCommunicationPageAccess } from "@/lib/communication/team/require-team-communication-access";

type Props = {
  params: Promise<{ teamId: string }>;
  searchParams: Promise<{ communicationId?: string }>;
};

export default async function TeamKommunikationPage({ params, searchParams }: Props) {
  const { teamId } = await params;
  const { communicationId } = await searchParams;
  const access = await requireTeamCommunicationPageAccess(teamId);

  const [page, unreadCount, viewerPersonId, workspace] = await Promise.all([
    listTeamChatMessages({
      tenantId: access.tenantId,
      teamId,
      viewerUserId: access.userId,
      viewerCanSend: access.canSend,
      focusCommunicationId: communicationId ?? null,
    }),
    getTeamChatUnreadCount({
      tenantId: access.tenantId,
      teamId,
      viewerUserId: access.userId,
    }),
    resolvePersonIdForUser(access.userId, access.tenantId).catch(() => null),
    loadWorkspace(access),
  ]);

  let focusEngagementSummary = null;
  if (communicationId?.trim()) {
    const canInspect = await canInspectTeamCommunicationEngagementDetail({
      tenantId: access.tenantId,
      teamId,
      communicationId: communicationId.trim(),
      viewerUserId: access.userId,
      viewerCanSend: access.canSend,
    });
    if (canInspect) {
      focusEngagementSummary = await getTeamCommunicationEngagementSummary({
        tenantId: access.tenantId,
        teamId,
        communicationId: communicationId.trim(),
      });
    }
  }

  return (
    <TeamChatView
      teamId={teamId}
      initialMessages={page.messages}
      initialOlderCursor={page.nextOlderCursor}
      initialHasMoreOlder={page.hasMoreOlder}
      canSend={access.canSend}
      viewerPersonId={viewerPersonId}
      focusCommunicationId={communicationId ?? null}
      initialUnreadCount={unreadCount}
      focusEngagementSummary={focusEngagementSummary}
      workspace={workspace}
    />
  );
}

async function loadWorkspace(access: TeamCommunicationPageAccess): Promise<TeamCommunicationWorkspaceData> {
  const session = await auth();
  const [team, season, drafts, documentAccess] = await Promise.all([
    prisma.team.findFirst({ where: { id: access.teamId, tenantId: access.tenantId }, select: { name: true } }),
    prisma.teamSeason.findFirst({ where: { teamId: access.teamId, team: { tenantId: access.tenantId, isActive: true },
      status: "ACTIVE", ...currentTeamSeasonWhere() }, select: { displayName: true, season: { select: { name: true } } } }),
    access.canSend ? listTeamWorkspaceDrafts(access) : Promise.resolve([]),
    session?.user.id === access.userId && (!session.user.activeTenantId || session.user.activeTenantId === access.tenantId)
      ? resolveTeamDocumentAccess({ ...access, membershipId: session.user.activeMembershipId })
      : Promise.resolve(null),
  ]);
  // Communication privileges do not imply private document access. Return only minimal metadata after the separate guard.
  const documents = documentAccess ? await prisma.teamDocument.findMany({
    where: { tenantId: access.tenantId, teamId: access.teamId },
    select: { id: true, title: true }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 3,
  }) : null;
  return { teamName: season?.displayName ?? team?.name ?? "Team", seasonName: season?.season.name ?? null,
    draftOnly: communicationIsDraftOnly(), drafts, documents, canManageDocuments: documentAccess?.canManageDocuments ?? false };
}
