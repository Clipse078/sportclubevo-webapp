const escape=(v:string)=>v.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;").replaceAll("'","&#39;");
export function swissExpiry(date:Date){
 return new Intl.DateTimeFormat("de-CH",{timeZone:"Europe/Zurich",day:"numeric",month:"long",year:"numeric",hour:"2-digit",minute:"2-digit"}).format(date)+" Uhr (Schweizer Zeit)";
}
export function personalBody(body:string,first:string){
 return first?body.replace(/^Guten Tag(?=\r?\n)/,"Guten Tag "+first):body;
}
export function dispatchMail(name:string,path:string|null,origin:string,text:string,url?:string,member?:string,test=false){
 const crest=path&&/^\/(?!\/)[a-zA-Z0-9_./-]+$/.test(path)?'<img width="64" alt="" style="vertical-align:middle;margin-right:16px;background:white;border-radius:8px" src="'+escape(origin+path)+'">':"";
 const link=url&&url.startsWith(origin+"/")&&/^https:\/\//.test(origin)?url:null;
 const parts=link?text.split(link):[text];
 const body=escape(parts[0].replace(/Persönlicher Link zur Datenschutzerklärung:\s*$/,"").trim()).replaceAll("\n","<br>");
 const details=escape(parts.slice(1).join(" ").trim()).replaceAll("\n","<br>");
 const platformLogo=/^https:\/\/[a-z0-9.-]+(?::\d+)?$/i.test(origin)?`<img src="${escape(origin+"/images/branding/sportclubevo_logo.png")}" width="116" height="22" alt="Bereitgestellt von SportClubEvo" style="display:block;border:0;max-width:100%;height:auto">`:"Bereitgestellt von SportClubEvo";
 return `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f2f5f9;font:16px/1.55 Arial,sans-serif;color:#142e47"><tr><td align="center" style="padding:20px 6px">
 <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;table-layout:fixed;overflow-wrap:anywhere;word-break:break-word;background:#fff;text-align:left;border-radius:16px;border:1px solid #dae3ed">
 <tr><td style="background:#122e49;color:white;font:bold 26px Arial;padding:22px;border-radius:16px 16px 0 0">${crest}${escape(name)}</td></tr>
 <tr><td style="padding:24px;font:16px/1.6 Arial;color:#142e47">
 <div style="font:bold 12px Arial;letter-spacing:1px;color:#135493">${test?"TEST · ":""}DATENSCHUTZ &amp; MEDIENFREIGABE</div>
 <h1 style="font:bold 23px/1.2 Arial;margin:10px 0 20px">Einverständnis&shy;erklärung für Foto- und Videoaufnahmen</h1>
 ${member?'<div style="background:#eef5ff;border-left:4px solid #105399;padding:12px 16px;margin-bottom:20px;font-size:14px">Diese Anfrage betrifft<br><strong style="font-size:20px">'+escape(member)+'</strong></div>':""}
 ${body}
 ${link?`<p style="margin:24px 0 10px"><a href="${escape(link)}" style="display:inline-block;padding:15px 18px;background:#104e91;color:white;font:bold 16px/1.4 Arial;border-radius:10px;text-decoration:none">${test?"Vorschau öffnen":"Einverständnis&shy;erklärung öffnen"} &rarr;</a></p>
 <div style="font-size:14px;color:#405675">Ca. 2 Minuten · ${test?"Simulation mit Vereinslogin":"Persönlicher Zugang"}</div>
 <p style="border-top:1px solid #dde5ed;padding-top:16px;font-size:14px;color:#405675">${details}</p>`:""}
 <div style="font:12px Arial;color:#53677b;margin-top:12px">${platformLogo}</div></td></tr></table></td></tr></table>`;
}

export function audienceIntro(body:string,first:string,self:boolean){
 const standard="Bitte teilen Sie uns mit, ob wir Bilder und Videos von Ihnen oder Ihrem Kind auf unserer Website, in sozialen Medien und in gedruckten Vereinspublikationen verwenden dürfen.";
 const intro="Für unsere Vereinskommunikation möchten wir gerne wissen, ob wir Foto- und Videoaufnahmen "+(self?"von Ihnen":"Ihres Kindes")+" verwenden dürfen.\n\nDie Erklärung umfasst unsere Vereinswebsite, unsere offiziellen Social-Media-Kanäle und gedruckte Vereinspublikationen.";
 return personalBody(body.replace(standard,intro),first);
}
