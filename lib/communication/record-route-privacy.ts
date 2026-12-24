/** A per-recipient reply address is a private routing credential. Keep this
 * module dependency-free for use in both DTOs and selection validation.
 * Match the whole token even if a mail client escaped or dropped the prefix.
 * Permit formatting only BETWEEN token characters. Never normalize the
 * whole message, which would damage ordinary spacing and joined emoji.
 * These expressions are for redaction and rejection only. Inbound routing
 * continues to require a valid unmodified address. */
const fold = String.raw`(?:[\s\p{Cf}>]|=\r?\n|%0[ad]|%20)*`;
const recordPrefix = ["s", "c", "e", "2", "-"].join(fold);
const replyPrefix = String.raw`reply(?:\+|%2b|%252b)`;
// Older threads have only the reply+ marker. A bare 48-digit reference
// without either marker is ordinary content and must remain readable.
const credential = `(?:${replyPrefix}(?:${fold}${recordPrefix})?|${recordPrefix})(?:${fold}[a-f0-9]){48}`;
const route = new RegExp(`${credential}(?:(?:@|%40|%2540)[a-z0-9.-]+)?`, "giu");
const hasCredential = new RegExp(credential, "iu");

// Most bodies and short address labels never need the Unicode scan.
function couldContainRoute(value: string) {
  return value.length >= 53 && ((value.includes("2") && value.includes("-")) ||
    value.includes("+") || value.includes("%"));
}

export function hideReplyRoute(value: string) {
  return couldContainRoute(value) ? value.replace(route, "[Antwortadresse]") : value;
}

export function containsReplyRoute(value: string) {
  return couldContainRoute(value) && hasCredential.test(value);
}

/** Do not keep the mailbox domain as part of a filename. Call after
 * validation and before forming an object key or returning a download name. */
export function privateRouteSafeFilename(name: string, original?: string | null) {
  // The filename sanitizer can replace quote markers with dashes.
  // Inspect both forms, but use only the sanitized extension.
  if (!containsReplyRoute(name) && !(original && original !== name && containsReplyRoute(original))) return name;
  const extension = name.match(/\.[a-z0-9]{1,12}$/i)?.[0] ?? "";
  return "Anhang" + extension;
}
