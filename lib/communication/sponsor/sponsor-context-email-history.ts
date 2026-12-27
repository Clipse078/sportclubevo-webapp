import { prisma } from "@/lib/db/prisma";
import { assertTenantId, CommunicationServiceError } from "@/lib/communication/errors";
import { resolveSponsorRecordCommunicationAccess } from "./sponsor-record-delivery-guard";
import { TeamCommunicationForbiddenError } from "@/lib/communication/team/team-communication-errors";
import { getAuthorizedContextEmailThread, listAuthorizedContextEmailHistory } from "@/lib/communication/inbox/context-email-history";
import { listAuthorizedRecordMessageHistory } from "@/lib/communication/record-message-history";

/**
 * Context-specific access adapter: no new role or access implied by a sponsor
 * permission, and inbox permission alone never grants sponsor profile access.
 * Inactive sponsor records retain historical read access; this never permits send.
 */
type SponsorHistoryInput = { tenantId: string; tenantKey: string; userId: string; sponsorOrganisationId: string };

async function authorizeSponsorHistory(input: SponsorHistoryInput) {
  const tenantId = assertTenantId(input.tenantId);
  const access = await resolveSponsorRecordCommunicationAccess(prisma, {
    tenantId, tenantKey: input.tenantKey, actorUserId: input.userId,
  });
  if (!access || !access.canViewSponsor) {
    throw new TeamCommunicationForbiddenError("SPONSOR_AUDIENCE_SELECT_DENIED");
  }
  if (!access.canView) {
    throw new CommunicationServiceError("TENANT_FORBIDDEN", "Kein Zugriff auf das Kommunikationscenter.");
  }
  const sponsor = await prisma.sponsorOrganisation.findFirst({
    where: { tenantId, id: input.sponsorOrganisationId },
    select: { id: true, status: true },
  });
  if (!sponsor) throw new CommunicationServiceError("TARGET_NOT_FOUND", "Sponsor nicht gefunden.");
  return {
    scope: { tenantId, contextKind: "SPONSOR_ORGANISATION" as const, contextId: sponsor.id },
    canReviewMessage: sponsor.status === "ACTIVE" && access.canSend,
  };
}

export async function listSponsorContextEmailHistory(input: SponsorHistoryInput & { cursor?: string }) {
  return listAuthorizedContextEmailHistory((await authorizeSponsorHistory(input)).scope, input.cursor);
}

export async function getSponsorContextEmailThread(input: SponsorHistoryInput & { conversationId: string; beforeMessageId?: string }) {
  return getAuthorizedContextEmailThread((await authorizeSponsorHistory(input)).scope, input.conversationId, input.beforeMessageId);
}

/** Record-native messages and explicit legacy email associations share one authorized surface. */
export async function loadSponsorCommunicationWorkspace(input: SponsorHistoryInput & {
  cursor?: string; conversationId?: string; beforeMessageId?: string; recordBeforeMessageId?: string;
}) {
  const { scope, canReviewMessage } = await authorizeSponsorHistory(input);
  // Optional legacy mailbox history must not suppress the record-native timeline.
  const [record, legacy] = await Promise.allSettled([
    listAuthorizedRecordMessageHistory({
      tenantId: scope.tenantId, targetType: scope.contextKind, targetId: scope.contextId,
    }, input.recordBeforeMessageId),
    (async () => {
      if (input.conversationId) {
        const thread = await getAuthorizedContextEmailThread(scope, input.conversationId, input.beforeMessageId);
        if (thread) return { thread, history: null };
      }
      return { thread: null, history: await listAuthorizedContextEmailHistory(scope, input.cursor) };
    })(),
  ]);
  return {
    canReviewMessage,
    record: record.status === "fulfilled" ? record.value : null,
    legacy: legacy.status === "fulfilled" ? legacy.value : null,
  };
}

