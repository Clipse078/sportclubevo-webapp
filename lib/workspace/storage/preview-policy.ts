/** Explicit browser-safe inline types; no wildcard image MIME, parameters or active content. */
const INLINE = new Set(["application/pdf", "image/jpeg", "image/png", "image/webp", "image/gif"]);

export function workspaceInlinePreviewMime(value: string): string | null {
  const mime = value.trim().toLowerCase();
  return INLINE.has(mime) ? mime : null;
}

export function isWorkspaceInlinePreviewSupported(mimeType: string): boolean {
  return workspaceInlinePreviewMime(mimeType) !== null;
}

/** Provider headers must agree with the stored allowlisted type. Never trust an
 * object storage response to select an active same-origin content type. */
export function matchesWorkspaceInlinePreviewMime(expected: string, actual: string): boolean {
  const mime = workspaceInlinePreviewMime(expected);
  return mime !== null && workspaceInlinePreviewMime(actual) === mime;
}

export function assertWorkspaceInlinePreviewSupported(mimeType: string): boolean {
  return isWorkspaceInlinePreviewSupported(mimeType);
}
