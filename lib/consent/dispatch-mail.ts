export function dispatchMail(name:string,path:string|null,origin:string,text:string,url?:string){
 const escape=(v:string)=>v.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;").replaceAll("'","&#39;");
 const crest=path&&/^\/(?!\/)[a-zA-Z0-9_./-]+$/.test(path)?'<img width="64" alt="" style="vertical-align:middle;margin-right:16px;background:white;border-radius:8px" src="'+escape(origin+path)+'">':"";
 const body=url?text.split(url).map(escape).join('<a href="'+escape(url)+'">Persönliche Erklärung öffnen</a>'):escape(text);
 return '<div style="max-width:600px;margin:auto;font:16px/1.6 Arial;color:#122e49"><div style="background:#122e49;color:white;font-size:26px;font-weight:bold;padding:24px">'+crest+escape(name)+'</div><div style="padding:24px">'+body.replaceAll("\n","<br>")+'</div></div>';
}
