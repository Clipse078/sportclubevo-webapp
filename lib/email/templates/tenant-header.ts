import { escapeHtml } from "@/lib/email/escape-html";
import { emailLogo } from "./email-frame";

export type EmailBrand = { name: string; crest?: string | null; wordmark: string };

export function tenantEmailHeader({ name, crest, wordmark }: EmailBrand) {
  let logo = "";
  if (crest) {
    try {
      const url = new URL(crest, wordmark || undefined);
      if (url.protocol === "https:" && !url.username && !url.password) {
        logo = `<td width="36" align="right" valign="middle"><img src="${escapeHtml(url.href)}" width="30" alt="" style="display:block;width:30px;height:auto;border:0" /></td>`;
      }
    } catch { /* Keep the club name when artwork is unavailable. */ }
  }
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="table-layout:fixed;font-family:Arial,Helvetica,sans-serif"><tr>
    <td width="46%" align="left" valign="middle">${emailLogo(wordmark)}</td>
    <td align="right" valign="middle" style="padding-left:8px;font:bold 13px/17px Arial,sans-serif;color:#172B42;overflow-wrap:anywhere;word-wrap:break-word">${escapeHtml(name)}</td>
    ${logo}
  </tr></table>`;
}
