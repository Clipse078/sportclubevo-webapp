"use client";
import {useState,useRef} from "react";
import {UploadCloud,Download,Users,ArrowRight,CheckCircle2} from "lucide-react";
import {PersonAvatar} from "@/components/shared/PersonAvatar";
import {fields,readCsv,template} from "@/lib/people/member-import";
import type {Review} from "@/lib/people/member-import-service";
import {checkMembers} from "@/app/(admin)/dashboard/mitglieder/import-actions";
import s from "./MemberUpload.module.css";

type Sheet=ReturnType<typeof readCsv>;
export function MemberUpload({tenantId,club,teams}:{tenantId:string;club:string;teams:{id:string;name:string}[]}){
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
 const valid=sheet&&[0,1,3].every(i=>sheet.mapping[i]>=0)&&selected.length===new Set(selected).size;
 const rows=sheet?.rows.map(row=>sheet.mapping.map(i=>row[i]?.trim()??""))??[];
 const labels=[...new Set(rows.flatMap(r=>r[12].split("|").map(v=>v.trim()).filter(Boolean)))];
 async function submit(){
   if(!valid||busy||labels.length>160)return;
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
 return <section className={s.box} aria-busy={busy}>
   <header><div><small>{club} · Mitglieder</small><h2>Mitglieder importieren</h2></div>
   <a download="SCE-Mitglieder.csv" href={"data:text/csv;charset=utf-8,"+encodeURIComponent(template)}><Download size={16}/> CSV-Vorlage</a></header>
   {review?.done?<div role="status"><CheckCircle2/> {review.count} Mitglieder und {review.links} Kaderplätze angelegt. <button onClick={reset}>Weitere Datei</button></div>:<>
   <ol>{["Datei","Zuordnung","Bestätigung"].map((v,i)=><li key={v} aria-current={(locked?2:sheet?1:0)===i?"step":undefined}>{i+1} · {v}</li>)}</ol>
   {!sheet?<><input ref={file} type="file" accept=".csv" hidden onChange={e=>{void open(e.target.files?.[0]);e.target.value=""}}/>
   <button type="button" className={s.drop} disabled={busy} data-over={over} onClick={()=>file.current?.click()} onDragOver={e=>{e.preventDefault();setOver(true)}} onDragLeave={()=>setOver(false)} onDrop={e=>{e.preventDefault();setOver(false);if(e.dataTransfer.files.length===1)void open(e.dataTransfer.files[0]);else warn("Eine Datei pro Import wählen.")}}>
   <UploadCloud size={31}/><strong>CSV hier ablegen oder auswählen</strong>Excel → CSV UTF-8 · bis 2’000 Zeilen · 2 MB</button>
   <p>Vorname, Nachname und Eintritt sind Pflicht. Nur die zugeordneten Felder werden zur Prüfung an SCE gesendet.</p>
   <p>Mehrere Teams mit | trennen oder identische Personendaten mit derselben Mitgliedsnummer pro Team wiederholen. Teams müssen in der aktiven Saison bestehen.</p></>:<>
   <div className={s.bar}><strong><Users size={18}/> {rows.length} Datenzeilen · {labels.length} Teamnamen</strong><button disabled={busy} onClick={reset}>Datei entfernen</button></div>
   <fieldset disabled={busy||locked}>
   <details open={!valid||labels.length>160}><summary>Spalten zuordnen · {selected.length} erkannt</summary>
   <div className={s.grid}>{fields.map((name,i)=><label key={name}>{name}{[0,1,3].includes(i)?" *":""}
   <select value={sheet.mapping[i]} onChange={e=>{result(null);map(new Map());show({...sheet,mapping:sheet.mapping.map((v,j)=>i===j?Number(e.target.value):v)})}}><option value={-1}>Nicht übernehmen</option>{sheet.headers.map((h,j)=><option key={j} value={j}>{j+1} · {h}</option>)}</select></label>)}</div></details>
   {labels.length>160&&<p role="alert">Mehr als 160 Teamnamen. Zuordnung prüfen oder Datei aufteilen.</p>}
   {labels.length>0&&labels.length<=160&&<details><summary>Teams zuordnen · {labels.length}</summary>
   <div className={s.grid}>{labels.map(v=><label key={v}>{v}<select value={aliases.get(v)??""} onChange={e=>{result(null);map(new Map(aliases).set(v,e.target.value))}}><option value="">Nach Name erkennen</option>{teams.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></label>)}</div></details>}
   </fieldset>
   {!valid&&<p role="alert">Pflichtfelder zuordnen und jede Spalte nur einmal verwenden.</p>}
   {valid&&<div>{rows.slice(0,3).map((r,i)=><div className={s.person} key={i}><PersonAvatar name={r[0]+" "+r[1]}/><b>{r[0]} {r[1]}</b><span>{r[12]||"Ohne Team"}</span></div>)}</div>}
   <p>Eintritt und Geburt als TT.MM.JJJJ oder JJJJ-MM-TT. Mitgliedschaft ist standardmässig Aktiv. Weitere Werte sind Passiv, Ehrenmitglied und Andere.</p>
   {review&&review.issues.length>0&&<div className={s.issues} role="alert"><strong>Bitte korrigieren · keine Änderungen gespeichert</strong>{review.issues.map((v,i)=><p key={i}>Zeile {v.row} · {v.reason}</p>)}{review.issues.length===100&&<p>Erste 100 Hinweise</p>}</div>}
   {locked&&<p role="status"><b>{club} · {review.count} neue Mitglieder · {review.links} Kaderplätze</b><br/>Keine bestehenden Daten werden geändert. Keine Logins, E-Mails oder Veröffentlichung der Kaderplätze.</p>}
   <div className={s.bar}>{locked&&<button disabled={busy} onClick={()=>result(null)}>Zurück</button>}<button className={s.primary} disabled={!valid||busy||labels.length>160} onClick={submit}>{busy?"Bitte warten …":locked?review.count+" Mitglieder anlegen":"Import prüfen"}<ArrowRight size={16}/></button></div>
   </>}
   {error&&<p role="alert">{error}</p>}</>}
 </section>
}
