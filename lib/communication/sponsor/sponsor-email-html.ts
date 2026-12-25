export type SponsorBrand={name:string;key:string;logoUrl:string|null};
const escapeHtml=(s:string)=>s.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;");
export const hasClubCrest=(b:SponsorBrand)=>b.key==="fc-allschwil" && b.logoUrl==="/images/logos/fc-allschwil.png";
export function sponsorEmailHtml(text:string,brand:SponsorBrand={name:"SportClubEvo",key:"",logoUrl:null}) {
  const name=escapeHtml(brand.name);
  const safe=escapeHtml(text).replace(/\r?\n/g,"<br>");
  const crest=hasClubCrest(brand)?'<td width="108" valign="middle"><img src="cid:club-v2@sportclubevo.com" alt="FCA" width="80" height="80" style="display:block;border:6px solid #fff;box-shadow:0 2px 12px #eaded2;background-color:#fff;border-radius:9px;color:#282927"></td>':"";
  return `<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>@media(max-width:480px){.pad{padding-left:18px!important;padding-right:18px!important}.outer{padding:8px 4px!important}.msg{font-size:16px!important}.title{font-size:21px!important}}</style></head>
<body style="margin:0;background:#f5f4f1;color:#282927;font-family:Arial,Helvetica,sans-serif">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" bgcolor="#f5f4f1"><tr><td align="center" class="outer" style="padding:28px 8px">
<!--[if mso]><table role="presentation" width="600"><tr><td><![endif]-->
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" bgcolor="#ffffff" style="max-width:600px;border-radius:18px;overflow:hidden;border:1px solid #e6e2dd">
<tr><td class="pad" bgcolor="#fff9f2" style="padding:22px 28px;border-radius:17px 17px 0 0;background-image:linear-gradient(112deg,#fff 0%,#fffaf5 53%,#f9e4d1 100%);color:#282927">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr>${crest}<td valign="middle" style="color:#292d2e;font:700 28px/1.22 Arial,sans-serif;overflow-wrap:anywhere" class="title"><div style="color:#9b451d;font:700 10px/1.5 Arial,sans-serif;letter-spacing:2.2px;padding-bottom:3px">SPONSORING</div>${name}</td></tr></table>
</td></tr>
<tr><td bgcolor="#bf602e" height="3" style="height:3px;line-height:3px;font-size:1px;background-image:linear-gradient(90deg,#ae4318,#e58744 52%,#f6bd83)">&nbsp;</td></tr>
<tr><td class="pad msg" style="padding:26px 28px 24px;font:16px/1.55 Arial,sans-serif;color:#303230;overflow-wrap:anywhere;word-break:break-word">${safe}</td></tr>
<tr><td class="pad" style="padding:0 28px 22px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td bgcolor="#fbf4ec" style="border-left:3px solid #bf602e;border-radius:0 8px 8px 0;padding:12px 14px;background-image:linear-gradient(100deg,#faf1e7,#fffaf5);font:14px/1.5 Arial,sans-serif;color:#583622">Du kannst <strong>direkt auf diese E-Mail antworten</strong>.</td></tr></table></td></tr>
<tr><td align="center" style="border-top:1px solid #e9e5df;padding:16px 8px 18px;border-radius:0 0 17px 17px;background:#fff">
<div style="color:#706860;font:11px/1.4 Arial,sans-serif;padding-bottom:9px">Versendet mit</div>
<table role="presentation" cellpadding="0" cellspacing="0" align="center"><tr><td><img width="134" alt="SportClubEvo" src="cid:sce-v2@sportclubevo.com" style="display:block;border:0;height:auto;color:#343434;font:12px Arial"></td><td style="padding:0 9px;color:#766e65;font:11px Arial">by</td><td><img width="98" alt="Tulip Digital" src="cid:tulip-v2@sportclubevo.com" style="display:block;border:0;height:auto;color:#343434;font:12px Arial"></td></tr></table>
</td></tr></table><!--[if mso]></td></tr></table><![endif]-->
</td></tr></table></body></html>`;
}
