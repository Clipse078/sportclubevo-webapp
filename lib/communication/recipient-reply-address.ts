import { randomBytes } from "node:crypto";
import { normalizeCommunicationRecipientEmail } from "@/lib/communication/known-email-candidates";

/**
 * A separate opaque capability for each recipient delivery. This is not an
 * authenticated sender identity; only a verified provider event with possession
 * of the secret recipient address and matching From may be attached to a record.
 * The secret remains in the server-side outbound replyToAddress snapshot.
 */
const PREFIX = "reply+sce2-";
const ADDRESS_PATTERN = /^reply\+sce2-[a-f0-9]{48}$/;
export function normalizeRecipientReplyMailbox(value: string): string | null {
  if (typeof value !== "string" || /[\r\n\0]/.test(value)) return null;
  const trimmed = value.trim();
  // Never interpret a list such as "other@club.test, Name <sender@...>"
  // as a single principal. A quoted display name may contain commas.
  const angle = trimmed.match(/^(?:"[^"<>@]*"\s*|[^"<>,;:@]*)<([^<>]+)>$/);
  return normalizeCommunicationRecipientEmail(angle?.[1] ?? trimmed);
}

/** Recheck the normalized shape before both persistence and file retrieval. */
export function isDirectRecordReply(email: {
  toAddresses: readonly string[]; ccAddresses: readonly string[]; bccAddresses: readonly string[];
}) {
  return Array.isArray(email.toAddresses) && email.toAddresses.length === 1 &&
    typeof email.toAddresses[0] === "string" &&
    Array.isArray(email.ccAddresses) && email.ccAddresses.length === 0 &&
    Array.isArray(email.bccAddresses) && email.bccAddresses.length === 0;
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
  if (!Array.isArray(addresses) || addresses.some(value => typeof value !== "string")) return {kind:"INVALID"};
  const candidates = addresses.filter(value => value.toLowerCase().includes(PREFIX));
  if (!candidates.length) return { kind: "LEGACY" };
  if (candidates.length !== 1 || !domain?.trim()) return { kind: "INVALID" };
  const address = normalizeRecipientReplyMailbox(candidates[0]);
  if (!address) return { kind: "INVALID" };
  const [local, host] = address.split("@");
  if (!ADDRESS_PATTERN.test(local) || host !== domain.trim().toLowerCase()) return { kind: "INVALID" };
  // Mixed legacy/v2 routing addresses are ambiguous.
  if (addresses.some(value => !value.toLowerCase().includes(PREFIX) && /reply\+/i.test(value))) return { kind: "INVALID" };
  return { kind: "CAPABILITY", address };
}

