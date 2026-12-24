/** A per-recipient reply address is a private routing credential. Keep this
 * module dependency-free for use in both DTOs and selection validation.
 * Match the whole token even if a mail client escaped or dropped the prefix. */
export function hideReplyRoute(value: string) {
  return value.replace(/(?:reply(?:\+|%2b|%252b))?sce2-[a-f0-9]{48}(?:(?:@|%40|%2540)[a-z0-9.-]+)?/gi, "[Antwortadresse]");
}

export function containsReplyRoute(value: string) {
  return /sce2-[a-f0-9]{48}/i.test(value);
}

/** Do not keep the mailbox domain as part of a filename. Call after
 * validation and before forming an object key or returning a download name. */
export function privateRouteSafeFilename(name: string) {
  if (!containsReplyRoute(name.replace(/\p{Cf}/gu, ""))) return name;
  const extension = name.match(/\.[a-z0-9]{1,12}$/i)?.[0] ?? "";
  return "Anhang" + extension;
}
