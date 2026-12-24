"use client";
import {SwitchThumb} from "@/components/ui/SwitchToggle";
import {useState,useRef} from "react";
import {supportsChannel,channels,tiers,rearrange,byTier,visible,safeUrl,channelApproved,type Slot,type Channel,type Partner} from "@/lib/sponsoring/studio/model";
import {saveEdition} from "@/lib/sponsoring/studio/save";
import css from "./Studio.module.css";

type Props={tenantKey:string;channel:Channel;focus?:string;day:string;ready:boolean;live:number;people:Partner[];
 history:{version:number;items:Slot[];label:string}[];stats:{partner:string;views:number;clicks:number}[]};
export default function Studio({tenantKey,channel,focus,people,history,live,day,ready,stats}:Props){
 const [past,setPast]=useState<Slot[][]>([]);
 const [rows,set]=useState<Slot[]>(history[0]?.items??[]);
 const [id,select]=useState(focus||rows[0]?.id||people[0]?.id||"");
 const [date,simulate]=useState(day);
 const [mobile,resize]=useState(false);
 const [preview,show]=useState(false);
 const [at,schedule]=useState("");
 const [busy,wait]=useState(false);
 const [message,notify]=useState("");
 const drag=useRef(-1);
 const lookup=new Map(people.map(p=>[p.id,p]));
 const person=lookup.get(id);
 const row=rows.find(r=>r.id===id);
 const board=channel==="board";
 async function baseline(file:File){
 try{
 if(file.size>250000)throw Error();
 const list:unknown=JSON.parse(await file.text())[channel];
 if(!Array.isArray(list)||!list.length||list.length>300)throw Error();
 const missing:string[]=[];
 const next:Slot[]=[];
 for(const [i,x] of list.entries()){
 if(typeof x?.name!=="string"||typeof x.websiteUrl!=="string"||!safeUrl(x.websiteUrl))throw Error();
 const matches=people.filter(p=>p.name.trim().toLowerCase()===x.name.trim().toLowerCase());
 if(matches.length!==1){missing.push(x.name);continue;}
 const main=channel.endsWith("-2027")&&i===0;
 next.push({id:matches[0].id,locked:main,tier:main?"Hauptsponsor":"Partner",scale:100,url:x.websiteUrl,deal:"",from:"",to:""});
 }
 if(missing.length){notify("Zuerst Sponsorennamen abgleichen · "+missing.join(", "));return;}
 if(new Set(next.map(x=>x.id)).size!==next.length)throw Error();
 if(!rows.length||confirm("Aktuelle Auswahl im Entwurf ersetzen?"))change(next);
 }catch{notify("Export prüfen. Die Auswahl bleibt unverändert.");}
 }
 function change(next:Slot[]){
 if(next===rows)return;
 setPast([...past.slice(-29),rows]);set(next);notify("Ungespeicherte Änderungen");
 }
 function patch(data:Partial<Slot>){change(rows.map(r=>r.id===id?{...r,...data}:r));}
 function move(i:number,j:number){change(rearrange(rows,i,j));}
 async function save(mode:"draft"|"now"|"schedule"){
 if(mode!=="draft"&&!window.confirm(channels[channel]+" · "+rows.length+" Plätze. Eine geplante Veröffentlichung wird ersetzt. "+(!rows.length?"Die Liste wird geleert. ":"")+"Fortfahren?"))return;
 wait(true);
 try{
 const error=await saveEdition({mode,channel,version:history[0]?.version??0,items:rows,at:at?new Date(at).toISOString():null});
 if(error)notify(error);else window.location.reload();
 }catch{notify("Verbindung prüfen und erneut versuchen.");}finally{wait(false);}
 }
 return <div className={css.wrap}>
 <nav aria-label="Platzierung">{Object.entries(channels).filter(([key])=>supportsChannel(tenantKey,key)).map(([key,title])=><a key={key} aria-current={key===channel?"page":undefined}
 onClick={e=>{if(past.length&&!confirm("Ungespeicherte Änderungen verwerfen?"))e.preventDefault();}}
 href={"?view=studio&channel="+key+"&sponsor="+encodeURIComponent(id)}>{title}</a>)}</nav>
 <div className={css.bar}>
 <b>{live?"Live · V"+live:"Noch keine Studio-Version live"}</b>
 <button disabled={!past.length} onClick={()=>{set(past[past.length-1]);setPast(past.slice(0,-1));notify("");}}>Rückgängig</button>
 <button onClick={()=>change(byTier(rows))}>Nach Stufe sortieren</button>
 <button aria-pressed={mobile} onClick={()=>resize(!mobile)}>{mobile?"Desktop":"Mobil"}</button>
 <button aria-pressed={preview} onClick={()=>show(!preview)}>{preview?"Bearbeiten":"Vorschau"}</button>
 <input aria-label="Vorschau am" type="date" value={date} onChange={e=>simulate(e.target.value||day)}/>
 </div>
 <div className={css.split}><section>
 <h2>{channels[channel]} · {rows.length}</h2>
 <p>{preview?"Simulation · "+date:"Logo ziehen oder mit den Pfeilen verschieben. Fixierte Plätze bleiben beim Sortieren erhalten."}</p>
 {!rows.length&&<p className={css.empty}>Sponsor auswählen und die Anzeige einschalten. Die erste Veröffentlichung ersetzt die gesamte Liste für diesen Bereich.</p>}
 <div className={css.grid} data-mobile={mobile}>
 {rows.map((x,i)=>{
 const p=lookup.get(x.id), active=visible(x,p,date)&&channelApproved(channel,p,x.deal)&& (board||!!p?.logoUrl&&safeUrl(p.logoUrl)&&safeUrl(x.url));
 if(preview&&!active)return null;
 const metric=stats.find(s=>s.partner===x.id);
 const adjacent=(dir:number)=>{let j=i+dir;while(rows[j]?.locked)j+=dir;return j;};
 return <article key={x.id} data-selected={!preview&&x.id===id} draggable={!preview&&!x.locked}
 onDragStart={e=>{drag.current=i;e.dataTransfer.setData("text/plain",x.id);}} onDragEnd={()=>{drag.current=-1;}}
 onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();if(!preview)move(drag.current,i);}}>
 {!preview&&<small>{i+1} · {x.locked?"Fixiert · ":""}{active?x.tier:"Ausserhalb der Freigabe"}</small>}
 <button className={css.logo} onClick={()=>select(x.id)}>
 {p?.logoUrl&&<span><img draggable={false} src={p.logoUrl} alt="" style={{transform:"scale("+x.scale/100+")"}}/></span>}
 {p?.name??"Inaktiven Sponsor entfernen"}</button>
 {!preview&&<><div><button disabled={x.locked||adjacent(-1)<0} aria-label={p?.name+" nach vorne"} onClick={()=>move(i,adjacent(-1))}>←</button>
 <button disabled={x.locked||adjacent(1)>=rows.length} aria-label={p?.name+" nach hinten"} onClick={()=>move(i,adjacent(1))}>→</button></div>
 {!board&&<small>{metric?metric.views+" Sichtkontakte · "+metric.clicks+" Klicks":"Keine Messwerte"} · 30 Tage</small>}</>}
 </article>})}</div></section>
 <aside><h2>Platzierung</h2>
 <label>Sponsor<select value={id} onChange={e=>select(e.target.value)}>{people.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
 <label><SwitchThumb id="show-placement" checked={!!row} disabled={!person&&!row} onChange={()=>change(row?rows.filter(r=>r.id!==id):[...rows,{id,locked:false,tier:"Partner",scale:100,url:"",deal:"",from:"",to:""}])}/> {board?"Infoboard-Platzierung":"Website-Platzierung"}</label>
 {row&&<>
 <label><SwitchThumb id="pin-placement" checked={row.locked} onChange={()=>patch({locked:!row.locked})}/> Position fixieren</label>
 <label>Stufe<select value={row.tier} onChange={e=>patch({tier:e.target.value as Slot["tier"]})}>{tiers.map(t=><option key={t}>{t}</option>)}</select></label>
 {!board?<><label>Zieladresse<input type="url" placeholder="https://" value={row.url} onChange={e=>patch({url:e.target.value})}/></label>
 {(!safeUrl(row.url)||!safeUrl(person?.logoUrl??""))&&<p>Zum Veröffentlichen sind eine HTTPS-Adresse und ein öffentliches Logo erforderlich.</p>}
 <label>Logogrösse · {row.scale} %<input type="range" min="60" max="140" step="5" value={row.scale} onChange={e=>patch({scale:Number(e.target.value)})}/></label></>:<p>Nur für freigegebene Sponsoren und passende Engagements im Tagesplan.</p>}
 {!channelApproved(channel,person,row.deal)&&<p>Für die Veröffentlichung zuerst die Kanal-Freigabe im Sponsorprofil prüfen.</p>}
 <label>Engagement<select value={row.deal} onChange={e=>patch({deal:e.target.value})}><option value="">Ohne zusätzliche Bindung</option>{person?.engagements.map(d=><option key={d.id} value={d.id}>{d.title} · {d.firstOn} – {d.endOn}</option>)}</select></label>
 <label>Von<input type="date" value={row.from} onChange={e=>patch({from:e.target.value})}/></label>
 <label>Bis einschliesslich<input type="date" value={row.to} onChange={e=>patch({to:e.target.value})}/></label></>}
 <hr/>{!board&&<label>Website-Bestand laden<input type="file" accept=".json" onChange={e=>{const file=e.target.files?.[0];if(file)void baseline(file);e.target.value="";}}/></label>}<label>Version als Entwurf laden<select value="" onChange={e=>{const v=history.find(h=>h.version===Number(e.target.value));if(v)change(v.items);}}><option value="">Verlauf öffnen</option>{history.map(h=><option key={h.version} value={h.version}>V{h.version} · {h.label}</option>)}</select></label>
 <button disabled={busy||!ready} onClick={()=>save("draft")}>Entwurf speichern</button>
 <label>Veröffentlichung · Ortszeit<input type="datetime-local" value={at} onChange={e=>schedule(e.target.value)}/></label>
 <button className="fca-button-primary" disabled={busy||!ready} onClick={()=>save(at?"schedule":"now")}>{at?"Planen":"Jetzt veröffentlichen"}</button>
 <p role="status">{message}</p></aside></div></div>;
}
