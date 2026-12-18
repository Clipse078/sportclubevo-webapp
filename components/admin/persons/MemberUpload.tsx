"use client";
import {useState,useRef} from "react";
import {UploadCloud,Download,Users,ArrowRight,CheckCircle2} from "lucide-react";
import {PersonAvatar} from "@/components/shared/PersonAvatar";
import {fields,readCsv,template,unresolvedColumn} from "@/lib/people/member-import";
import type {Review} from "@/lib/people/member-import-service";
import {checkMembers} from "@/app/(admin)/dashboard/mitglieder/import-actions";
import s from "./MemberUpload.module.css";
import {ClubcornerUpload} from "./ClubcornerUpload";
import type {MemberImportSourceId} from "@/lib/people/member-import-sources";

type Sheet=ReturnType<typeof readCsv>;
export function MemberUpload({tenantId,club,teams,preview=false,availableSources=["csv"]}:{availableSources?:readonly MemberImportSourceId[];preview?:boolean;tenantId:string;club:string;teams:{id:string;name:string}[]}){
 const [source,setSource]=useState<"sce"|"clubcorner">("sce");
 const [sheet,show]=useState<Sheet|null>(null),[review,result]=useState<Review|null>(null);
 const [error,warn]=useState(""),[busy,wait]=useState(false),[over,setOver]=useState(false);
 const [aliases,map]=useState(new Map<string,string>());
 const file=useRef<HTMLInputElement>(null);
 function reset(){show(null);result(null);warn("");map(new Map());setOver(false)}
 async function open(f?:File){
   if(!f||busy)return;
   reset();wait(true);
   try{
     if(!/\.csv$/i.test(f.name)||f.size>2000000)throw Error("Bitte eine CSV-Datei bis 2 MB wählen.");
     const text=new TextDecoder("utf-8",{fatal:true}).decode(await f.arrayBuffer());
     show(readCsv(text));
   }catch(e){warn(e instanceof TypeError?"Bitte als CSV UTF-8 speichern.":(e as Error).message)}
   finally{wait(false)}
 }
 const selected=sheet?.mapping.filter(i=>i>=0)??[];
 const unresolved=fields.filter((_,i)=>sheet?.mapping[i]===unresolvedColumn);
 const valid=sheet&&!unresolved.length&&[0,1,3].every(i=>sheet.mapping[i]>=0)&&selected.length===new Set(selected).size;
 const rows=sheet?.rows.map(row=>sheet.mapping.map(i=>row[i]?.trim()??""))??[];
 const labels=[...new Set(rows.flatMap(r=>r[12].split("|").map(v=>v.trim()).filter(Boolean)))];
 async function submit(){
   if(!valid||busy||labels.length>160||preview&&review?.digest&&!review.issues.length)return;
   const payload=JSON.stringify(rows.map(row=>row.map((v,i)=>i!==12?v:v.split("|").map(t=>aliases.get(t.trim())||t.trim()).join("|"))));
   if(new Blob([payload]).size>750000||rows.some(row=>row.some(v=>v.length>180))){warn("Datei aufteilen oder Felder auf 180 Zeichen kürzen.");return}
   wait(true);warn("");
   try{
     const next=await checkMembers(tenantId,payload,review?.digest??"");
     result(next);
     if(next.done){show(null);map(new Map())}
   }catch{result(null);warn("Importstatus unklar. Verein, Rechte und Mitgliederliste prüfen, dann erneut prüfen.")}
   finally{wait(false)}
 }
 const locked=!!review&&!review.issues.length;
 const ignored=sheet?.headers.filter((_,i)=>!selected.includes(i))??[];
 if(source==="clubcorner"&&availableSources.includes("clubcorner"))return <ClubcornerUpload tenantId={tenantId} club={club} onBack={()=>setSource("sce")}/>;
 return <><section className={s.box} aria-busy={busy}>
   <header><div><small>{club} · Mitglieder</small><h2>Mitglieder importieren</h2></div>
   {availableSources.includes("clubcorner")&&<button type="button" disabled={busy} onClick={()=>{reset();setSource("clubcorner")}}>Clubcorner-Dateien</button>}
   <a download="SCE-Mitglieder.csv" href={"data:text/csv;charset=utf-8,"+encodeURIComponent(template)}><Download size={16}/> CSV-Vorlage</a></header>
   {review?.done?<div role="status"><CheckCircle2/> {review.count} Mitglieder und {review.links} Kaderplätze angelegt. <button onClick={reset}>Weitere Datei</button></div>:<>
   <ol>{["Datei","Zuordnung","Bestätigung"].map((v,i)=><li key={v} aria-current={(locked?2:sheet?1:0)===i?"step":undefined}>{i+1} · {v}</li>)}</ol>
   {preview&&<div className={s.safe}>Vorschau · Nur Testdaten verwenden. Der Import endet nach der Prüfung.</div>}
   {!sheet?<><input ref={file} type="file" accept=".csv" hidden onChange={e=>{void open(e.target.files?.[0]);e.target.value=""}}/>
   <button type="button" className={s.drop} disabled={busy} data-over={over} onClick={()=>file.current?.click()} onDragOver={e=>{e.preventDefault();setOver(true)}} onDragLeave={()=>setOver(false)} onDrop={e=>{e.preventDefault();setOver(false);if(e.dataTransfer.files.length===1)void open(e.dataTransfer.files[0]);else warn("Eine Datei pro Import wählen.")}}>
   <span className={s.upload}><UploadCloud size={26}/></span><strong>CSV hier ablegen oder auswählen</strong>Excel → CSV UTF-8 · bis 2’000 Zeilen · 2 MB</button>
   <div className={s.hints}><div><b>Pflichtfelder</b>Vorname, Nachname und Eintritt</div><div><b>Datenschutz</b>Nur zugeordnete Felder werden geprüft.</div></div>
   <details><summary>Wie erfasse ich mehrere Teams?</summary><p>Bestehende Teams der aktiven Saison mit | trennen, z. B. U14 | U15. Alternativ dieselbe Mitgliedsnummer und identische Personendaten je Team wiederholen. Ohne Team bleibt die Person Vereinsmitglied.</p></details></>:<>
   <div className={s.bar}><strong><Users size={18}/> {rows.length} Datenzeilen · {labels.length} Teamnamen</strong><button disabled={busy} onClick={reset}>Datei entfernen</button></div>
   {ignored.length>0&&<p className={s.notice}>Nicht übernommen · {ignored.join(", ")}</p>}
   <fieldset disabled={busy||locked}>
   <details open={!valid||labels.length>160}><summary>Spalten zuordnen · {selected.length} erkannt</summary>
   <div className={s.grid}>{fields.map((name,i)=><label key={name}>{name}{[0,1,3].includes(i)?" *":""}
   <select value={sheet.mapping[i]} onChange={e=>{result(null);map(new Map());show({...sheet,mapping:sheet.mapping.map((v,j)=>i===j?Number(e.target.value):v)})}}>{sheet.mapping[i]===unresolvedColumn&&<option disabled value={unresolvedColumn}>Spalte wählen</option>}<option value={-1}>Nicht übernehmen</option>{sheet.headers.map((h,j)=><option key={j} value={j}>{j+1} · {h} · {sheet.rows[0][j]?.slice(0,32)}</option>)}</select></label>)}</div></details>
   {labels.length>160&&<p role="alert">Mehr als 160 Teamnamen. Zuordnung prüfen oder Datei aufteilen.</p>}
   {labels.length>0&&labels.length<=160&&<details><summary>Teams zuordnen · {labels.length}</summary>
   <div className={s.grid}>{labels.map(v=><label key={v}>{v}<select value={aliases.get(v)??""} onChange={e=>{result(null);map(new Map(aliases).set(v,e.target.value))}}><option value="">Nach Name erkennen</option>{teams.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></label>)}</div></details>}
   </fieldset>
   {unresolved.length>0?<p role="alert">Mehrere Spalten passen zu {unresolved.join(", ")}. Bitte die passende Spalte auswählen oder das optionale Feld auslassen.</p>:!valid&&<p role="alert">Pflichtfelder zuordnen und jede Spalte nur einmal verwenden.</p>}
   {valid&&!locked&&<div><small>Stichprobe · erste {Math.min(3,rows.length)} Zeilen</small>{rows.slice(0,3).map((r,i)=><div className={s.person} key={i}><PersonAvatar name={r[0]+" "+r[1]}/><b>{r[0]} {r[1]}</b><span>{r[12].split("|").map(v=>teams.find(t=>t.id===aliases.get(v.trim()))?.name||v).join(" · ")||"Ohne Team"}</span></div>)}</div>}
   {!locked&&<p>Eintritt und Geburt als TT.MM.JJJJ oder JJJJ-MM-TT. Mitgliedschaft ist standardmässig Aktiv. Weitere Werte sind Passiv, Ehrenmitglied und Andere.</p>}
   {review&&review.issues.length>0&&<div className={s.issues} role="alert"><strong>{review.issueCount} Hinweise · keine Änderungen gespeichert</strong>{review.issues.map((v,i)=><p key={i}>Zeile {v.row} · {v.reason}</p>)}{review.issueCount>100&&<p>Erste 100 Hinweise</p>}</div>}
   {locked&&<div className={s.totals}>
    <div>Mitglieder<b>{review.count}</b></div><div>Kaderplätze<b>{review.links}</b></div><div>Ohne Team<b>{review.unassigned}</b></div>
   </div>}
   {locked&&review.distribution.length>0&&<details><summary>{review.distribution.length} Teams · Verteilung prüfen</summary>
    <div className={s.breakdown}>{review.distribution.map((team,i)=><div key={i}><span>{team.name}</span><b>{team.count}</b></div>)}</div>
   </details>}
   {locked&&<p role="status"><b>{club} · {review.count} neue Mitglieder · {review.links} Kaderplätze</b><br/>Keine bestehenden Daten werden geändert. Keine Logins, E-Mails oder Veröffentlichung der Kaderplätze.</p>}
   <div className={s.bar}>{locked&&<button disabled={busy} onClick={()=>result(null)}>Zurück</button>}{locked&&preview?<strong><CheckCircle2 size={16}/>Prüfung abgeschlossen</strong>:<button className={s.primary} disabled={!valid||busy||labels.length>160} onClick={submit}>{busy?"Bitte warten …":locked?review.count+" Mitglieder anlegen":"Import prüfen"}<ArrowRight size={16}/></button>}</div>
   </>}
   {error&&<p role="alert">{error}</p>}</>}
 </section>
 </>
}


