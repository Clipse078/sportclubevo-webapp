import {prepareAnnualRequests} from "@/lib/sponsoring/engagements/recurring";
import { timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { isExternalSideEffectConfigured } from "@/lib/server/external-side-effect-policy";
import { processSponsorContractReminders } from "@/lib/sponsoring/sponsor-contract-reminder-processor";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET?.trim();
  const supplied = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  if (!secret || process.env.VERCEL_ENV === "preview" || !isExternalSideEffectConfigured("cron", ["CRON_SECRET"])
    || supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const reminders = await processSponsorContractReminders();
  const invoiceRequests = await prepareAnnualRequests();
  return NextResponse.json({...reminders, invoiceRequests});
}
