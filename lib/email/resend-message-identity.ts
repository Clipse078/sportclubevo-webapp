import { Resend } from "resend";
import { isExternalSideEffectConfigured } from "@/lib/server/external-side-effect-policy";
import { normalizeStrictInternetMessageId } from "@/lib/email/reply-headers";
import { normalizeCommunicationRecipientEmail } from "@/lib/communication/known-email-candidates";
import { withOutboundEmailOperationTimeout } from "@/lib/email/outbound-email-operation-timeout";

export type ResendMessageIdentity = { providerMessageId: string; internetMessageId: string; fromAddress: string; toAddress: string };

function senderAddress(value: unknown): string | null {
  if (typeof value !== "string" || /[\x00-\x1f\x7f]/.test(value)) return null;
  const own = normalizeCommunicationRecipientEmail(value);
  if (own) return own;
  const formatted = value.match(/^[^<>]*<([^<>]+)>$/);
  return formatted ? normalizeCommunicationRecipientEmail(formatted[1]) : null;
}

/** Resend's verified GET response; strict single-recipient identity only. */
export function parseResendMessageIdentity(data: unknown, expectedProviderId: string): ResendMessageIdentity | null {
  if (!data || typeof data !== "object") return null;
  const row = data as Record<string, unknown>;
  if (row.id !== expectedProviderId || !expectedProviderId || expectedProviderId.length > 200 ||
      /[\x00-\x20\x7f]/.test(expectedProviderId)) return null;
  // Do not assume a single recipient merely because "to" has one entry.
  const noAdditionalRecipients = (value: unknown) => value == null || (Array.isArray(value) && value.length === 0);
  if (!noAdditionalRecipients(row.cc) || !noAdditionalRecipients(row.bcc)) return null;
  const internetMessageId = normalizeStrictInternetMessageId(row.message_id);
  if (!internetMessageId || /@sportclubevo\.local>$/i.test(internetMessageId)) return null;
  const fromAddress = senderAddress(row.from);
  const toAddress = Array.isArray(row.to) && row.to.length === 1 && typeof row.to[0] === "string"
    ? normalizeCommunicationRecipientEmail(row.to[0]) : null;
  if (!fromAddress || !toAddress) return null;
  return { providerMessageId: expectedProviderId, internetMessageId, fromAddress, toAddress };
}

/**
 * Read-only retrieval, never retries or sends an email. Use separately after
 * provider acceptance so a metadata timeout can never downgrade a SENT row.
 * This adapter is not used by a live scheduler until reconciliation gates pass.
 */
export async function retrieveResendMessageIdentity(providerMessageId: string): Promise<ResendMessageIdentity | null> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey || !isExternalSideEffectConfigured("resend", ["RESEND_API_KEY", "EMAIL_FROM"])) return null;
  const resend = new Resend(apiKey);
  try {
    const { data, error } = await withOutboundEmailOperationTimeout("retrieveResendMessageIdentity", resend.emails.get(providerMessageId));
    return error ? null : parseResendMessageIdentity(data, providerMessageId);
  } catch {
    // An unavailable metadata read is safe to retry on its own; never resend.
    return null;
  }
}
