import { randomBytes } from "node:crypto";
import { prisma } from "@/lib/db/prisma";
import { normalizeCommunicationRecipientEmail } from "@/lib/communication/known-email-candidates";
import type { CommunicationThreadRecord } from "@/lib/communication/thread-service";

/**
 * A separate opaque capability for each recipient delivery. This is not an
 * authenticated sender identity; only a verified provider event with possession
 * of the secret recipient address and matching From may be attached to a record.
 * The secret remains in the server-side outbound replyToAddress snapshot.
 */
const PREFIX = "reply+sce2-";
const ADDRESS_PATTERN = /^reply\+sce2-[a-f0-9]{48}$/;
function mailboxAddress(value: string): string | null {
  if (/[\r\n]/.test(value)) return null;
  const trimmed = value.trim();
  const angle = trimmed.match(/^[^<>]*<([^<>]+)>$/);
  return normalizeCommunicationRecipientEmail(angle?.[1] ?? trimmed);
}

export function newRecipientReplyAddress(domain = process.env.EMAIL_INBOUND_DOMAIN): string | null {
  const host = domain?.trim().toLowerCase();
  if (!host || !normalizeCommunicationRecipientEmail(`reply@${host}`) || host.includes("@")) return null;
  return `${PREFIX}${randomBytes(24).toString("hex")}@${host}`;
}

export function parseRecipientReplyAddress(addresses: readonly string[], domain = process.env.EMAIL_INBOUND_DOMAIN):
  { kind: "LEGACY" } | { kind: "INVALID" } | { kind: "CAPABILITY"; address: string } {
  // A malformed or wrong-domain v2 address must never fall back to the old
  // thread token resolver (which historically accepted any recipient domain).
  const candidates = addresses.filter(value => value.toLowerCase().includes(PREFIX));
  if (!candidates.length) return { kind: "LEGACY" };
  if (candidates.length !== 1 || !domain?.trim()) return { kind: "INVALID" };
  const address = mailboxAddress(candidates[0]);
  if (!address) return { kind: "INVALID" };
  const [local, host] = address.split("@");
  if (!ADDRESS_PATTERN.test(local) || host !== domain.trim().toLowerCase()) return { kind: "INVALID" };
  // Mixed legacy/v2 routing addresses are ambiguous.
  if (addresses.some(value => !value.toLowerCase().includes(PREFIX) && /reply\+/i.test(value))) return { kind: "INVALID" };
  return { kind: "CAPABILITY", address };
}

export async function resolveRecipientReplyThread(input: {
  address: string; fromAddress: string | null; provider: string;
}): Promise<CommunicationThreadRecord | null> {
  if (input.provider !== "resend" || !input.fromAddress) return null;
  const sender = mailboxAddress(input.fromAddress);
  if (!sender) return null;
  const matches = await prisma.communicationMessage.findMany({
    where: {
      replyToAddress: input.address,
      direction: "OUTBOUND",
      channel: "EMAIL",
      status: "SENT",
      provider: "resend",
      providerMessageId: { not: null },
      sentAt: { not: null },
      thread: { targetType: "SPONSOR_ORGANISATION" },
    },
    select: {
      tenantId: true, threadId: true, toAddresses: true,
      thread: {
        select: { id: true, tenantId: true, targetType: true, targetId: true, inboundReplyToken: true, createdByUserId: true, createdAt: true, updatedAt: true },
      },
    },
    take: 2,
  });
  // Never guess if a capability is duplicated, the delivery was not recorded,
  // or multiple recipients were included in the originating message.
  if (matches.length !== 1) return null;
  const row = matches[0];
  if (row.thread.tenantId !== row.tenantId || row.thread.id !== row.threadId ||
      row.thread.targetType !== "SPONSOR_ORGANISATION" ||
      !Array.isArray(row.toAddresses) || row.toAddresses.length !== 1 ||
      typeof row.toAddresses[0] !== "string" ||
      normalizeCommunicationRecipientEmail(row.toAddresses[0]) !== sender) return null;
  const sponsor = await prisma.sponsorOrganisation.findFirst({
    where: { id: row.thread.targetId, tenantId: row.tenantId },
    select: { id: true },
  });
  return sponsor ? row.thread : null;
}
