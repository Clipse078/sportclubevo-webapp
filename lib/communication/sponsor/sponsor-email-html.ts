export type SponsorBrand={name:string;key:string;logoUrl:string|null};
const escapeHtml=(s:string)=>s.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;");
export const hasClubCrest=(b:SponsorBrand)=>b.key==="fc-allschwil" && b.logoUrl==="/images/logos/fc-allschwil.png";
export function sponsorEmailHtml(text:string,brand:SponsorBrand={name:"SportClubEvo",key:"",logoUrl:null}) {
  const name=escapeHtml(brand.name);
  const safe=escapeHtml(text).replace(/\r?\n/g,"<br>");
  const crest=hasClubCrest(brand)?'<td width="108" valign="middle"><img src="cid:club-v2@sportclubevo.com" alt="FCA" width="80" height="80" style="display:block;border:6px solid #fff;background-color:#fff;border-radius:50%;color:#113e88"></td>':"";
  return `<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>@media(max-width:480px){.pad{padding-left:18px!important;padding-right:18px!important}.outer{padding:8px 4px!important}.msg{font-size:16px!important}.title{font-size:21px!important}}</style></head>
<body style="margin:0;background:#eff3f9;color:#152946;font-family:Arial,Helvetica,sans-serif">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" bgcolor="#eff3f9"><tr><td align="center" class="outer" style="padding:28px 8px">
<!--[if mso]><table role="presentation" width="600"><tr><td><![endif]-->
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" bgcolor="#ffffff" style="max-width:600px;border-radius:18px;overflow:hidden;border:1px solid #dfe6f2">
<tr><td class="pad" bgcolor="#113e88" style="padding:22px 28px;border-radius:17px 17px 0 0;background-image:linear-gradient(112deg,#082950 0%,#104ead 55%,#6046bf 100%);color:#fff">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr>${crest}<td valign="middle" style="color:#ffffff;font:700 26px/1.22 Arial,sans-serif;overflow-wrap:anywhere" class="title"><div style="color:#dcefff;font:700 10px/1.5 Arial,sans-serif;letter-spacing:2.2px;padding-bottom:3px">SPONSORING</div>${name}</td></tr></table>
</td></tr>
<tr><td bgcolor="#3b8cf7" height="3" style="height:3px;line-height:3px;font-size:1px;background-image:linear-gradient(90deg,#29cede,#5086ff 52%,#b281fa)">&nbsp;</td></tr>
<tr><td class="pad msg" style="padding:26px 28px 24px;font:16px/1.55 Arial,sans-serif;color:#192d48;overflow-wrap:anywhere;word-break:break-word">${safe}</td></tr>
<tr><td class="pad" style="padding:0 28px 22px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td bgcolor="#edf4ff" style="border-radius:10px;padding:12px 14px;background-image:linear-gradient(100deg,#eaf5ff,#f3efff);font:14px/1.5 Arial,sans-serif;color:#203e74">Du kannst <strong>direkt auf diese E-Mail antworten</strong>.</td></tr></table></td></tr>
<tr><td align="center" style="border-top:1px solid #e7ebf3;padding:16px 8px 18px;border-radius:0 0 17px 17px;background:#fff">
<div style="color:#586a82;font:11px/1.4 Arial,sans-serif;padding-bottom:9px">Vereinsplattform</div>
<table role="presentation" cellpadding="0" cellspacing="0" align="center"><tr><td><img width="116" alt="SportClubEvo" src="cid:sce-v2@sportclubevo.com" style="display:block;border:0;height:auto;color:#36445b;font:12px Arial"></td><td style="padding:0 11px;color:#68788e;font:11px Arial">by</td><td><img width="86" alt="Tulip Digital" src="cid:tulip-v2@sportclubevo.com" style="display:block;border:0;height:auto;color:#36445b;font:12px Arial"></td></tr></table>
</td></tr></table><!--[if mso]></td></tr></table><![endif]-->
</td></tr></table></body></html>`;
}
