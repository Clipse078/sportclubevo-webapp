import { escapeHtml } from "@/lib/email/escape-html";
import { copperHeader } from "./copper-light";
import { emailLogo } from "./email-frame";

export type EmailBrand = { name: string; crest?: string | null; wordmark: string };

export function tenantEmailHeader({ name, crest, wordmark }: EmailBrand) {
  let logo = "";
  if (crest) {
    try {
      const url = new URL(crest, wordmark || undefined);
      if (url.protocol === "https:" && !url.username && !url.password) {
        logo = `<td width="78" align="left" valign="middle"><img src="${escapeHtml(url.href)}" width="60" alt="" style="display:block;width:60px;height:auto;border:4px solid #fff;border-radius:8px;background:#fff" /></td>`;
      }
    } catch { /* Keep the club name when artwork is unavailable. */ }
  }
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="${copperHeader}table-layout:fixed;font-family:Arial,Helvetica,sans-serif"><tr>
    ${logo}
    <td align="left" valign="middle" style="padding:16px 8px;font:bold 21px/26px Arial,sans-serif;color:#292d2e;overflow-wrap:anywhere;word-wrap:break-word">${name ? escapeHtml(name) : emailLogo(wordmark)}</td>
  </tr></table>`;
}
