import { NextRequest, NextResponse } from "next/server";
import { requireSponsorApiManage } from "@/lib/sponsoring/sponsor-api-access";
import { searchSponsorReminderRecipients } from "@/lib/sponsoring/sponsor-reminder-recipients";

export async function GET(request: NextRequest) {
  const access = await requireSponsorApiManage();
  if (!access.ok) return access.response;

  const query = request.nextUrl.searchParams.get("q")?.trim().slice(0, 100) ?? "";
  if (query.length < 2) return NextResponse.json([]);

  return NextResponse.json(await searchSponsorReminderRecipients(access.ctx, query));
}
