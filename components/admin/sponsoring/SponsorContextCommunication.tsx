import { auth } from "@/auth";
import { RecordDeliveryComposer } from "@/components/admin/communication/shared/RecordDeliveryComposer";
import { usesSponsorPlatformSender } from "@/lib/communication/record-send-identity";
import { sponsorDeliveryConfig } from "@/lib/communication/sponsor/sponsor-delivery-config";
import { sponsorRecoveryNamespace } from "@/lib/communication/sponsor/sponsor-record-status-recovery";
import { sponsorDeliveryAction, sponsorRecoveryAction, sponsorUploadAction } from "@/lib/communication/sponsor/sponsor-delivery-actions";
import { RecordMessageComposer } from "@/components/admin/communication/shared/RecordMessageComposer";
import { checkSponsorMessagesAction, loadSponsorMessageRecipientsAction, reviewSponsorRecordDraftAction } from "@/lib/communication/sponsor/sponsor-record-composer-actions";
import { SPONSOR_CONTEXT_MAX_EXPLICIT_RECIPIENTS } from "@/lib/communication/sponsor/sponsor-context-recipient-selection";
import { jsonAddressList } from "@/lib/communication/inbox/conversation-detail-client-dto";
import { ContextEmailHistoryPanel } from "@/components/admin/communication/shared/ContextEmailHistoryPanel";
import { loadSponsorCommunicationWorkspace } from "@/lib/communication/sponsor/sponsor-context-email-history";
import { CommunicationServiceError } from "@/lib/communication/errors";
import { TeamCommunicationForbiddenError } from "@/lib/communication/team/team-communication-errors";

export type SponsorCommunicationSearch = { bereich?: string | string[]; communicationCursor?: string | string[]; communicationThread?: string | string[]; communicationBefore?: string | string[]; recordBefore?: string | string[] };
function safeId(value: string | string[] | undefined): string | undefined {
  return typeof value === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(value) ? value : undefined;
}

export async function SponsorContextCommunication({ tenantId, tenantKey, sponsorId, sponsorName, focused = false, search }: {
  tenantId: string; tenantKey: string; sponsorId: string; sponsorName?: string; focused?: boolean; search?: SponsorCommunicationSearch;
}) {
  const sponsorHref = `/dashboard/sponsoring/${encodeURIComponent(sponsorId)}`;
  const baseHref = focused ? sponsorHref + "?bereich=kommunikation" : sponsorHref;
  const session = await auth();
  const userId = session?.user?.effectiveUserId ?? session?.user?.id;
  if (!userId || session?.user?.activeTenantId !== tenantId) return <ContextEmailHistoryPanel baseHref={baseHref} state="denied" />;
  const delivery = sponsorDeliveryConfig(tenantId);
  const senderRead = delivery ? import("@/lib/db/prisma").then(({prisma})=>prisma.tenantModuleSender.findUnique({
    where:{tenantId_moduleKey:{tenantId,moduleKey:"sponsoring"}},select:{enabled:true},
  })).catch(()=>undefined) : undefined;
  const signer=[session.user.firstName,session.user.lastName].filter(Boolean).join(" ").trim();
  const expected = {tenantId, actorUserId: userId};
  const context = { tenantId, tenantKey, sponsorOrganisationId: sponsorId, userId };
  const historyCursor = safeId(search?.communicationCursor);
  const conversationId = safeId(search?.communicationThread);
  const messageCursor = safeId(search?.communicationBefore);
  try {
    const recordCursor = safeId(search?.recordBefore);
    const [{ record, legacy, canReviewMessage }, sender] = await Promise.all([loadSponsorCommunicationWorkspace({
      ...context, cursor: historyCursor, conversationId, beforeMessageId: messageCursor,
      recordBeforeMessageId: recordCursor,
    }), senderRead]);
  const deliveryEnabled = Boolean(delivery) && (sender?.enabled === true ||
    (sender === null && usesSponsorPlatformSender(tenantId)));
    return <ContextEmailHistoryPanel
      baseHref={baseHref} state="ready" historyCursor={historyCursor} contextLabel={sponsorName}
      composer={canReviewMessage && session?.user?.id === userId && !session?.user?.isImpersonating
        ? timeline => deliveryEnabled ? <RecordDeliveryComposer
            key={JSON.stringify([tenantId,userId,sponsorId])}
            command={sponsorDeliveryAction.bind(null,expected,sponsorId)}
            upload={delivery?.scanner ? sponsorUploadAction.bind(null,expected,sponsorId) : undefined}
            recovery={{namespace:sponsorRecoveryNamespace(expected,sponsorId), recover:sponsorRecoveryAction.bind(null,expected,sponsorId)}}
            loadRecipients={loadSponsorMessageRecipientsAction.bind(null,expected,sponsorId)}
            maxRecipients={SPONSOR_CONTEXT_MAX_EXPLICIT_RECIPIENTS}
            recordContext={sponsorName ? {label:sponsorName,contactsHref:sponsorHref+"#neuer-kontakt",initiallyOpen:focused,signature:signer ? "Freundliche Grüsse\n"+signer+"\nSponsoring" : undefined} : undefined}
          >{timeline}</RecordDeliveryComposer> : <RecordMessageComposer key={JSON.stringify([tenantId, userId, sponsorId])}
            loadRecipients={loadSponsorMessageRecipientsAction.bind(null, expected, sponsorId)}
            reviewDraft={reviewSponsorRecordDraftAction.bind(null, expected, sponsorId)}
            maxRecipients={SPONSOR_CONTEXT_MAX_EXPLICIT_RECIPIENTS}
            recordContext={sponsorName ? {label:sponsorName,contactsHref:sponsorHref+"#neuer-kontakt",initiallyOpen:focused} : undefined}>{timeline}</RecordMessageComposer> : undefined}
      checkMessages={!recordCursor && record?.revision && !record.invalidCursor && session?.user?.id === userId &&
        !session.user.isImpersonating && session.user.activeTenantId === tenantId
        ? checkSponsorMessagesAction.bind(null, {...expected, composer:canReviewMessage}, sponsorId, record.revision) : undefined}
      recordHistory={record} recordCursor={recordCursor}
      legacyUnavailable={!legacy} thread={legacy?.thread} messageCursor={messageCursor}
      threadUnavailable={Boolean(conversationId && legacy && !legacy.thread)}
      nextCursor={legacy?.history?.nextCursor}
      items={legacy?.history?.items.map(({ latestMessage, ...item }) => ({
        id: item.id, subject: item.subject, status: item.status, mailboxOrganization: item.mailboxOrganization, lastMessageAt: item.lastMessageAt.toISOString(),
        latestMessage: latestMessage ? { direction: latestMessage.direction, fromAddress: latestMessage.fromAddress, fromDisplayName: latestMessage.fromDisplayName, toAddresses: jsonAddressList(latestMessage.toAddresses), status: latestMessage.status, attachmentCount: latestMessage._count.attachmentLinks } : null,
      }))}
    />;
  } catch (error) {
    if (error instanceof TeamCommunicationForbiddenError || (error instanceof CommunicationServiceError && ["TENANT_FORBIDDEN","TARGET_NOT_FOUND"].includes(error.code))) return <ContextEmailHistoryPanel baseHref={baseHref} state="denied" />;
    // Optional read surface must never make the primary sponsor profile fail.
    return <ContextEmailHistoryPanel baseHref={baseHref} state="unavailable" historyCursor={historyCursor} />;
  }
}

