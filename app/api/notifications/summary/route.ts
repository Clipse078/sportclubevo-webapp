import { NextResponse } from "next/server";
import { getNotificationHeaderSummary } from "@/lib/notifications/read-service";
import { getNotificationRecipientContext } from "@/lib/notifications/server-context";

export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<NextResponse> {
  const ctx = await getNotificationRecipientContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const view = new URL(request.url).searchParams.get("view") === "badge" ? "badge" : "full";
  const summary = await getNotificationHeaderSummary(ctx.tenantId, ctx.userId, view);
  return NextResponse.json(summary, { headers: { "Cache-Control": "private, no-store" } });
}
