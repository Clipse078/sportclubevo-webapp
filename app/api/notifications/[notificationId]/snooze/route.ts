import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { NotificationAccessError, setNotificationSnooze } from "@/lib/notifications/read-service";
import { getNotificationRecipientContext } from "@/lib/notifications/server-context";

export const dynamic = "force-dynamic";

export async function PATCH(request: NextRequest, context: { params: Promise<{ notificationId: string }> }) {
  const ctx = await getNotificationRecipientContext();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body: unknown = await request.json().catch(() => null);
  const duration = body && typeof body === "object" && "duration" in body ? body.duration : null;
  if (duration !== "hour" && duration !== "day" && duration !== "clear") {
    return NextResponse.json({ error: "Invalid duration" }, { status: 400 });
  }
  const { notificationId } = await context.params;
  try {
    await setNotificationSnooze(ctx.tenantId, ctx.userId, notificationId, duration);
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof NotificationAccessError) return NextResponse.json({ error: "Not found" }, { status: 404 });
    return NextResponse.json({ error: "Interner Serverfehler" }, { status: 500 });
  }
}
