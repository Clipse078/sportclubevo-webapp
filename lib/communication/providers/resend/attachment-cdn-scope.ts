import "server-only";

const PROVIDER_ID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
export function isResendAttachmentProviderId(value: unknown): value is string {
  return typeof value === "string" && PROVIDER_ID.test(value);
}

/** The authenticated Resend list supplies the URL. Inbound and outbound
 * objects have different documented paths; never accept one for the other. */
export function scopedResendAttachmentUrl(raw: unknown, scope: {
  direction: "RECEIVED" | "SENT"; emailId: string; attachmentId: string;
}): URL | null {
  if (typeof raw !== "string" || raw.length > 8192 ||
      !isResendAttachmentProviderId(scope.emailId) ||
      !isResendAttachmentProviderId(scope.attachmentId)) return null;
  const prefix = scope.direction === "SENT" ? "/sending-iep/" : "/";
  try {
    const url = new URL(raw);
    return url.protocol === "https:" && url.hostname === "cdn.resend.app" &&
      !url.port && !url.username && !url.password && !url.hash && !!url.search &&
      url.pathname === `${prefix}${scope.emailId}/attachments/${scope.attachmentId}`
      ? url : null;
  } catch { return null; }
}
