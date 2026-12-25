import { copperHeader } from "./copper-light";
import { SPORTCLUBEVO_WORDMARK_ON_LIGHT_SURFACE_ASPECT } from "@/lib/branding/sportclubevo-platform-wordmark";
import { escapeHtml } from "@/lib/email/escape-html";

export const EMAIL_LOGO_WIDTH = 147;
export const EMAIL_LOGO_HEIGHT = Math.round(EMAIL_LOGO_WIDTH / SPORTCLUBEVO_WORDMARK_ON_LIGHT_SURFACE_ASPECT);
const copper = "#9A5F28";
const rule = "#E2E8F0";

export function emailLogo(src: string, width = EMAIL_LOGO_WIDTH): string {
  if (!src) return "<strong>SportClubEvo</strong>";
  const height = Math.round(width / SPORTCLUBEVO_WORDMARK_ON_LIGHT_SURFACE_ASPECT);
  return `<img src="${escapeHtml(src)}" alt="SportClubEvo" width="${width}" height="${height}"
    style="display:block;width:${width}px;max-width:100%;height:auto;border:0;" />`;
}

export function emailButton(url: string, label: string): string {
  return `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:24px 0 0;">
    <tr><td bgcolor="${copper}" style="background:${copper};border-radius:9px;mso-padding-alt:13px 20px;">
      <a href="${escapeHtml(url)}" style="display:inline-block;padding:13px 20px;color:#ffffff;font-size:15px;font-weight:600;line-height:22px;text-decoration:none;">${escapeHtml(label)}</a>
    </td></tr>
  </table>`;
}

export function emailFallbackLink(url: string, clickable = false): string {
  const safeUrl = escapeHtml(url);
  const address = clickable ? `<a href="${safeUrl}" style="color:${copper};">${safeUrl}</a>` : safeUrl;
  return `<p style="margin:18px 0 0;font-size:13px;line-height:1.6;color:#475569;">
    Falls der Button nicht funktioniert, kopiere diesen Link in deinen Browser:<br />
    <span style="word-break:break-all;">${address}</span></p>`;
}

/** Only pass trusted template fragments to the HTML slots. Text fields are escaped here. */
export function emailFrame(input: {
  title: string;
  headerHtml: string;
  bodyHtml: string;
  footerHtml?: string;
  preheader?: string;
  locale?: string;
}): string {
  return `<!DOCTYPE html>
<html lang="${escapeHtml(input.locale || "de")}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="color-scheme" content="light" />
  <title>${escapeHtml(input.title)}</title>
  <style>@media only screen and (max-width:480px){.sce-pad{padding:20px!important}.sce-outer{padding:12px 8px!important}}</style>
</head>
<body style="margin:0;padding:0;background:#F5F6F8;font-family:Arial,Helvetica,sans-serif;">
  ${input.preheader ? `<div style="display:none;max-height:0;overflow:hidden;mso-hide:all">${escapeHtml(input.preheader)}</div>` : ""}
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="table-layout:fixed;background:#F5F6F8;">
    <tr><td class="sce-outer" align="center" style="padding:32px 12px;">
      <!--[if mso]><table role="presentation" width="560" cellpadding="0" cellspacing="0"><tr><td><![endif]-->
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0"
        style="max-width:560px;table-layout:fixed;background:#ffffff;border:1px solid ${rule};border-radius:14px;overflow-wrap:anywhere;word-wrap:break-word;">
        <tr><td class="sce-pad" align="left" style="padding:24px 32px;${copperHeader}color:#334155;">
          ${input.headerHtml}
        </td></tr>
        <tr><td class="sce-pad" align="left" style="padding:30px 32px;font-size:15px;line-height:1.6;color:#334155;">
          <h1 style="margin:0 0 16px;font-size:22px;line-height:1.3;color:#0F172A;letter-spacing:-0.35px;">${escapeHtml(input.title)}</h1>
          ${input.bodyHtml}
        </td></tr>
        ${input.footerHtml ? `<tr><td class="sce-pad" align="left" style="padding:18px 32px;border-top:1px solid ${rule};font-size:13px;line-height:1.6;color:#475569;">
          ${input.footerHtml}
        </td></tr>` : ""}
      </table>
      <!--[if mso]></td></tr></table><![endif]-->
    </td></tr>
  </table>
</body>
</html>`;
}
