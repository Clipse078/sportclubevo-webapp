/**
 * POST /api/webhooks/resend/inbound
 *
 * COMM-02: Resend inbound email replies.
 *
 * - Verifies webhook signature (Standard Webhooks / Svix headers)
 * - Fetches full inbound email via Resend Receiving API
 * - Normalizes into provider-independent shape
 * - Persists tenant-safe inbound reply into CommunicationThread/CommunicationMessage
 *
 * Security:
 * - Never trusts tenantId from payload; tenant is derived from inbound reply token.
 * - Never logs full email bodies or secrets.
 * - Idempotent via (provider, providerMessageId) uniqueness.
 */

import { sponsorDeliveryConfig } from "@/lib/communication/sponsor/sponsor-delivery-config";
import { processRecordReplyFromResend } from "@/lib/communication/providers/resend/record-reply-processing";
import { communicationAttachmentStorage } from "@/lib/communication/attachment-storage";
import { isExternalSideEffectConfigured } from "@/lib/server/external-side-effect-policy";

import { parseRecipientReplyAddress } from "@/lib/communication/recipient-reply-address";
export const maxDuration = 60;
import { NextRequest, NextResponse } from "next/server";
import { persistInboundEmailReply } from "@/lib/communication/inbound-email-service";
import {
  getResendWebhookEventId,
  ResendWebhookVerificationError,
  verifyResendWebhookPayload,
} from "@/lib/communication/providers/resend/webhook-verification";
import {
  normalizeResendEmailReceivedEvent,
  ResendInboundEmailFetchError,
} from "@/lib/communication/providers/resend/received-normalization";

export async function POST(request: NextRequest) {
  const webhookSecret = process.env.RESEND_WEBHOOK_SECRET?.trim() ?? "";

  let rawPayload = "";
  try {
    rawPayload = await request.text();
  } catch (err) {
    console.error("Resend inbound webhook: failed to read body:", err);
    return NextResponse.json({ error: "Invalid payload." }, { status: 400 });
  }

  let verifiedEvent: unknown;
  try {
    verifiedEvent = verifyResendWebhookPayload({
      rawPayload,
      headers: request.headers,
      webhookSecret,
    });
  } catch (err) {
    if (err instanceof ResendWebhookVerificationError) {
      return NextResponse.json({ error: "Invalid webhook signature." }, { status: 401 });
    }
    console.error("Resend inbound webhook: signature verification crashed:", err);
    return NextResponse.json({ error: "Invalid webhook signature." }, { status: 401 });
  }

  // Route only signed record replies through the document-aware engine.
  // Keep existing non-record inbox traffic on its original path.
  const tenant = process.env.SCE_SPONSOR_DELIVERY_TENANT;
  const event = verifiedEvent as {type?:unknown;data?:{to?:unknown}};
  const to = event?.data?.to;
  if (tenant && event?.type==="email.received" && Array.isArray(to) &&
      parseRecipientReplyAddress(to).kind==="CAPABILITY") {
    const config = sponsorDeliveryConfig(tenant.split(",")[0] ?? "");
    const key = process.env.RESEND_RECEIVING_API_KEY;
    if (!config || !key || Buffer.byteLength(rawPayload)>100000 ||
        !isExternalSideEffectConfigured("inbound-email",["RESEND_RECEIVING_API_KEY","EMAIL_INBOUND_DOMAIN"])) {
      return NextResponse.json({ok:false},{status:503});
    }
    const status=await processRecordReplyFromResend({
      rawPayload:rawPayload,headers:request.headers,webhookSecret,expectedTenantId:tenant,
    },{
      scanner:config.scanner ?? undefined,storage:communicationAttachmentStorage,
      download:(url,init)=>fetch(url,init),
      listReceivedAttachments:async id=>{
        const result=await fetch("https://api.resend.com/emails/receiving/"+encodeURIComponent(id)+"/attachments",{
          headers:{Authorization:"Bearer "+key},cache:"no-store",redirect:"error",signal:AbortSignal.timeout(8000),
        });
        if(!result.ok) throw new Error("Attachment lookup unavailable");
        return result.json();
      },
    });
    if (status==="RETRY" || status==="SCAN_PENDING") return NextResponse.json({ok:false},{status:503});
    if (status==="REVIEW_REQUIRED" || status==="BLOCKED") console.warn("Sponsor reply requires review",status);
    return NextResponse.json({ok:true});
  }

  const providerEventId = getResendWebhookEventId(request.headers);

  try {
    const normalized = await normalizeResendEmailReceivedEvent({
      event: verifiedEvent,
      providerEventId,
    });
    if (!normalized) {
      // Verified but unsupported event type.
      return NextResponse.json({ ok: true }, { status: 200 });
    }

    const result = await persistInboundEmailReply(normalized);
    if (!result.ok) {
      return NextResponse.json({ error: "Invalid inbound email." }, { status: 400 });
    }

    // Unknown tokens are accepted but ignored (safe retry behavior).
    return NextResponse.json({ ok: true }, { status: 200 });
  } catch (err) {
    if (err instanceof ResendInboundEmailFetchError) {
      console.error("Resend inbound webhook: receiving.get failed:", {
        message: err.message,
        emailId: err.emailId,
        statusCode: err.statusCode,
        providerErrorName: err.providerErrorName,
        providerEventId,
      });
      return NextResponse.json({ error: "Upstream provider unavailable." }, { status: 502 });
    }
    console.error("Resend inbound webhook: processing failed:", err);
    return NextResponse.json({ error: "Webhook processing failed." }, { status: 500 });
  }
}
