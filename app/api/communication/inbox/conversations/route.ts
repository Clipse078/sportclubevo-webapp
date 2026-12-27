import type { NextRequest, NextResponse } from "next/server";
import { requireInboxTenantRoute } from "@/lib/communication/inbox/tenant-route-access";
import { INBOX_VIEW_PERMISSIONS } from "@/lib/communication/inbox/route-access";
import {
  listCommunicationCenterConversations,
  listCommunicationCenterMailboxCounts,
  type InboxConversationFilter,
} from "@/lib/communication/inbox/conversation-service";
import {
  INBOX_MAILBOX_VIEWS,
  type InboxMailboxView,
} from "@/lib/communication/inbox/inbox-mailbox-constants";
import { privateInboxJson } from "@/lib/communication/inbox/private-response";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest): Promise<NextResponse> {
  const access = await requireInboxTenantRoute(INBOX_VIEW_PERMISSIONS);
  if (!access.ok) return access.response;
  const { tenant, userId: userId } = access;

  const filter = (request.nextUrl.searchParams.get("filter") ?? "ALL") as InboxConversationFilter;
  const search = request.nextUrl.searchParams.get("search") ?? undefined;
  const cursor = request.nextUrl.searchParams.get("cursor") ?? undefined;
  const mailboxParam = request.nextUrl.searchParams.get("mailbox") ?? "INBOX";
  const mailbox = INBOX_MAILBOX_VIEWS.includes(mailboxParam as InboxMailboxView)
    ? (mailboxParam as InboxMailboxView)
    : "INBOX";

  if (request.nextUrl.searchParams.get("counts") === "1") {
    const counts = await listCommunicationCenterMailboxCounts({
      tenantId: tenant.id,
      userId,
    });
    return privateInboxJson({ counts });
  }

  const result = await listCommunicationCenterConversations({
    tenantId: tenant.id,
    userId,
    mailbox,
    filter,
    search,
    cursor,
  });

  return privateInboxJson(result);
}
