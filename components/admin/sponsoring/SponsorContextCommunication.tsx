import { auth } from "@/auth";
import { jsonAddressList } from "@/lib/communication/inbox/conversation-detail-client-dto";
import { ContextEmailHistoryPanel } from "@/components/admin/communication/shared/ContextEmailHistoryPanel";
import { listSponsorContextEmailHistory, getSponsorContextEmailThread } from "@/lib/communication/sponsor/sponsor-context-email-history";
import { CommunicationServiceError } from "@/lib/communication/errors";
import { TeamCommunicationForbiddenError } from "@/lib/communication/team/team-communication-errors";

export type SponsorCommunicationSearch = { communicationCursor?: string | string[]; communicationThread?: string | string[]; communicationBefore?: string | string[] };
function safeId(value: string | string[] | undefined): string | undefined {
  return typeof value === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(value) ? value : undefined;
}

export async function SponsorContextCommunication({ tenantId, tenantKey, sponsorId, search }: {
  tenantId: string; tenantKey: string; sponsorId: string; search?: SponsorCommunicationSearch;
}) {
  const baseHref = `/dashboard/sponsoring/${encodeURIComponent(sponsorId)}`;
  const session = await auth();
  const userId = session?.user?.effectiveUserId ?? session?.user?.id;
  if (!userId) return <ContextEmailHistoryPanel baseHref={baseHref} state="denied" />;
  const context = { tenantId, tenantKey, sponsorOrganisationId: sponsorId, userId };
  const historyCursor = safeId(search?.communicationCursor);
  const conversationId = safeId(search?.communicationThread);
  const messageCursor = safeId(search?.communicationBefore);
  try {
    if (conversationId) {
      const thread = await getSponsorContextEmailThread({ ...context, conversationId, beforeMessageId: messageCursor });
      if (thread) return <ContextEmailHistoryPanel baseHref={baseHref} state="ready" thread={thread} historyCursor={historyCursor} messageCursor={messageCursor} />;
    }
    const history = await listSponsorContextEmailHistory({ ...context, cursor: historyCursor });
    return <ContextEmailHistoryPanel
      baseHref={baseHref} state="ready" historyCursor={historyCursor}
      threadUnavailable={Boolean(conversationId)} nextCursor={history.nextCursor}
      items={history.items.map(({ latestMessage, ...item }) => ({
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
