import { tenantEmailHeader, type EmailBrand } from "@/lib/email/templates/tenant-header";
import { plainTextToSafeHtml } from "@/lib/communication/outbound-email-service";
import { buildNotificationAbsoluteHref } from "@/lib/notifications/internal-href";

export type RenderPlatformCommunicationEmailInput = {
  brand?: EmailBrand;
  tenantName: string;
  subject: string | null;
  bodyText: string;
  /** When set (EVO-07 rich signature), replaces auto-generated body HTML. */
  bodyHtmlOverride?: string | null;
  includeDeepLink: boolean;
  deepLinkPath?: string | null;
};

export type RenderedPlatformCommunicationEmail = {
  subject: string;
  html: string;
  text: string;
};

function sanitizeSubject(subject: string | null, tenantName: string): string {
  const trimmed = subject?.trim();
  if (trimmed) return trimmed.slice(0, 240);
  return `${tenantName} — Mitteilung`;
}

export function renderPlatformCommunicationEmail(
  input: RenderPlatformCommunicationEmailInput,
): RenderedPlatformCommunicationEmail {
  const subject = sanitizeSubject(input.subject, input.tenantName);
  const body = input.bodyText.trim();
  const deepLink =
    input.includeDeepLink && input.deepLinkPath
      ? buildNotificationAbsoluteHref(input.deepLinkPath)
      : null;

  // COMM-17 seam: signed preference-management / List-Unsubscribe headers deferred
  // until a cryptographically strong, tenant-scoped public token model exists.
  const textParts = [
    body,
    deepLink ? `\n\nIm SportClubEvo öffnen:\n${deepLink}` : "",
    `\n\n— ${input.tenantName}`,
  ].filter(Boolean);

  const bodyHtml =
    input.bodyHtmlOverride?.trim() ||
    plainTextToSafeHtml(body).replace("<p>", '<p style="margin:0 0 12px;font-family:sans-serif;">');

  const htmlParts = [
    tenantEmailHeader(input.brand ?? { name: input.tenantName, wordmark: "" }),
    bodyHtml,
    deepLink
      ? `<p style="margin:16px 0 0;font-family:sans-serif;"><a href="${deepLink}">Im SportClubEvo öffnen</a></p>`
      : "",
  ].filter(Boolean);

  return {
    subject,
    text: textParts.join("\n"),
    html: `<!DOCTYPE html><html><body><div style="max-width:560px;margin:0 auto">${htmlParts.join("")}</div></body></html>`,
  };
}
