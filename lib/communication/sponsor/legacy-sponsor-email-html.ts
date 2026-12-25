// Fixed trusted assets only. Keep v1 deterministic for provider receipt checks.
export type SponsorBrand={name:string;key:string;logoUrl:string|null};
export function legacySponsorEmailHtml(text: string, brand:SponsorBrand={name:"FC Allschwil",key:"fc-allschwil",logoUrl:"/images/logos/fc-allschwil.png"}) {
  const name=brand.name.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;");
  const path=brand.logoUrl??"";
  const origin=brand.key==="fc-allschwil"?"https://fcallschwil.sportclubevo.com":"https://app.sportclubevo.com";
  const logo=/^\/images\/logos\/[a-zA-Z0-9_-]+\.(png|jpe?g|webp)$/i.test(path)
    ? '<img src="'+origin+path+'" width="112" alt="'+name+'" style="display:block;width:112px;height:auto;border:0">'
    : "";
  const safe = text.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replace(/\r?\n/g,"<br>");
  return `<!doctype html><html lang="de"><body style="margin:0;background:#f3f6fa">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:20px 8px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:white;border-top:5px solid #0b4aa2">
<tr><td align="center" style="padding:28px 12px 18px">${logo}</td></tr>
<tr><td align="center" style="font:bold 14px Arial,sans-serif;letter-spacing:2px;color:#0b4aa2;padding-bottom:22px">${name} &middot; SPONSORING</td></tr>
<tr><td style="border-top:1px solid #e4e9ef;padding:28px;font:16px/1.6 Arial,sans-serif;color:#192a40;overflow-wrap:anywhere">${safe}</td></tr>
<tr><td style="padding:18px 28px;background:#0b4aa2;color:white;font:14px/1.5 Arial,sans-serif">Sie können direkt auf diese E-Mail antworten und Dokumente anhängen.</td></tr>
</table></td></tr></table></body></html>`;
}
