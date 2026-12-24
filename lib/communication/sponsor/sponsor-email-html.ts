// Fixed trusted assets only. Keep v1 deterministic for provider receipt checks.
export function sponsorEmailHtml(text: string) {
  const safe = text.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replace(/\r?\n/g,"<br>");
  return `<!doctype html><html lang="de"><body style="margin:0;background:#f3f6fa">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:20px 8px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:white;border-top:5px solid #0b4aa2">
<tr><td align="center" style="padding:28px 12px 18px"><img src="https://fcallschwil.sportclubevo.com/images/logos/fc-allschwil.png" width="112" alt="FC Allschwil" style="display:block;width:112px;height:auto;border:0"></td></tr>
<tr><td align="center" style="font:bold 14px Arial,sans-serif;letter-spacing:2px;color:#0b4aa2;padding-bottom:22px">FC ALLSCHWIL &middot; SPONSORING</td></tr>
<tr><td style="border-top:1px solid #e4e9ef;padding:28px;font:16px/1.6 Arial,sans-serif;color:#192a40;overflow-wrap:anywhere">${safe}</td></tr>
<tr><td style="padding:18px 28px;background:#0b4aa2;color:white;font:14px/1.5 Arial,sans-serif">Sie können direkt auf diese E-Mail antworten und Dokumente anhängen.</td></tr>
</table></td></tr></table></body></html>`;
}
