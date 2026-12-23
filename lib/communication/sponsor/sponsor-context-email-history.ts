import { prisma } from "@/lib/db/prisma";
import { assertTenantId, CommunicationServiceError } from "@/lib/communication/errors";
import { requireSponsorAudienceSelect } from "@/lib/sponsoring/sponsor-authorization";
import { INBOX_VIEW_PERMISSIONS, INBOX_REPLY_PERMISSIONS } from "@/lib/communication/inbox/authorization";
import { getRequestEffectivePermissions } from "@/lib/permissions/request-effective-permissions";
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
  const sponsorAccess = await requireSponsorAudienceSelect({ tenantId, tenantKey: input.tenantKey, userId: input.userId });
  const effective = await getRequestEffectivePermissions(input.userId, tenantId);
  if (!INBOX_VIEW_PERMISSIONS.some((permission) =>
    effective.tenant.includes(permission) || effective.platform.includes(permission))) {
    throw new CommunicationServiceError("TENANT_FORBIDDEN", "Kein Zugriff auf das Kommunikationscenter.");
  }
  const sponsor = await prisma.sponsorOrganisation.findFirst({
    where: { tenantId, id: input.sponsorOrganisationId },
    select: { id: true, status: true },
  });
  if (!sponsor) throw new CommunicationServiceError("TARGET_NOT_FOUND", "Sponsor nicht gefunden.");
  return {
    scope: { tenantId, contextKind: "SPONSOR_ORGANISATION" as const, contextId: sponsor.id },
    canReviewMessage: sponsor.status === "ACTIVE" && sponsorAccess.canManageSponsorData &&
      INBOX_REPLY_PERMISSIONS.some(permission => effective.tenant.includes(permission) || effective.platform.includes(permission)),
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

