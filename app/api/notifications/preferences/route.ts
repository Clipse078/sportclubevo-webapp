import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { isNotificationPreferenceType } from "@/lib/notifications/defaults";
import {
  listNotificationPreferencesForUser,
  upsertNotificationPreference,
} from "@/lib/notifications/preference-service";
import { getNotificationRecipientContext } from "@/lib/notifications/server-context";

export const dynamic = "force-dynamic";

export async function GET(): Promise<NextResponse> {
  const ctx = await getNotificationRecipientContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const preferences = await listNotificationPreferencesForUser(ctx.tenantId, ctx.userId);
  return NextResponse.json({ preferences });
}

export async function PUT(request: NextRequest): Promise<NextResponse> {
  const ctx = await getNotificationRecipientContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "Invalid input" }, { status: 400 });
  }

  const { notificationType, inAppEnabled, emailEnabled } = body as Record<string, unknown>;
  if (!isNotificationPreferenceType(notificationType) ||
      typeof inAppEnabled !== "boolean" || typeof emailEnabled !== "boolean") {
    return NextResponse.json({ error: "Invalid input" }, { status: 400 });
  }

  const preference = await upsertNotificationPreference(ctx.tenantId, ctx.userId, {
    notificationType,
    inAppEnabled,
    emailEnabled,
  });

  return NextResponse.json({ preference });
}
