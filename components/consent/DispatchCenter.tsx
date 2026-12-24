"use client";
import {useState,useRef,useEffect,type ReactNode} from "react";
import {useRouter} from "next/navigation";
import type {DispatchData} from "@/lib/consent/dispatch-report";
import type {CampaignReviewPerson} from "@/lib/consent/campaign-recipient-review";
import {runBatches} from "@/lib/consent/dispatch-plan";
import {reviewConsentCampaignRecipients,prepareConsentCampaign,approveConsentCampaign,checkDeliveryStatus,scheduleFirstGroup,myDispatchJobs,queueDispatch,dispatchSettings,testDispatch,saveDispatchOptions} from "@/app/(admin)/dashboard/persons/consent-campaign-actions";
import {SwitchToggle} from "@/components/ui/SwitchToggle";
import s from "./MemberPrivacy.module.css";

export type Recipient=CampaignReviewPerson&{mail?:DispatchData["mail"];age?:string;joined?:string;member?:boolean;csvMember?:boolean;adulthood?:boolean;report?:DispatchData};
type Plan={selection:string[];fingerprint:string;key:string;contacts:string[]};
const tabs=["Versand","Rückmeldungen","Eintritte","Automatik"];
const status:Record<string,string>={GRANTED:"Zugestimmt",DENIED:"Abgelehnt",WITHDRAWN:"Widerrufen",ANSWERED:"Beantwortet",NEW:"Noch nicht versendet",SENT:"Versendet",PENDING:"In Vorbereitung",CHECK:"Prüfen",PREPARED:"Vorbereitet",CANCELLED:"Abgebrochen",EXPIRED:"Abgelaufen",HELD:"Zurückgestellt",SENDING:"Versand läuft",UNCERTAIN:"Ungeklärt"};
export function DispatchCenter({people,renderBatch}:{people:Recipient[];renderBatch:(rows:Recipient[])=>ReactNode}){
 const [tab,view]=useState(0),[team,setTeam]=useState(""),[season,setSeason]=useState(""),[age,setAge]=useState(""),[since,setSince]=useState(""),[scope,setScope]=useState(""),[query,search]=useState(""),[limit,more]=useState(30);
 const [feedback,tell]=useState(""),[live,watch]=useState(false),router=useRouter();
 useEffect(()=>{if(!live)return;const id=setInterval(()=>{if(!document.hidden)router.refresh()},60000);return()=>clearInterval(id)},[live,router]);
 const teams=new Map<string,string>(),seasons=new Map<string,string>();
 for(const p of people)for(const a of p.report?.memberships??[]){if(a.seasonId)seasons.set(a.seasonId,a.season);if(a.id&&(season?a.seasonId===season:a.current))teams.set(a.id,a.name)}
 const list=people.filter(p=>(!age||p.age===age)&&(!since||!!p.joined&&p.joined>=since)&&(!season&&!team||p.report?.memberships.some(m=>(season?season===m.seasonId:m.current)&&(!team||m.id===team)))&&p.name.toLowerCase().includes(query.trim().toLowerCase()));
 const groups:[string,string,(p:Recipient)=>boolean][]=[
 ["","Alle",()=>true],["new","Nicht versendet",p=>p.mail==="NEW"],["open","Ohne Antwort",p=>p.mail==="SENT"&&!p.report?.answer&&!p.report?.failure],["done","Beantwortet",p=>!!p.report?.answer],["check","Klärung",p=>!!(p.adulthood||p.report?.renewal||p.mail==="CHECK"||p.age==="UNKNOWN")],["fail","Zustellung prüfen",p=>!!p.report?.failure],["renew","Erneuerung",p=>!!(p.report?.renewal||p.adulthood)],["import","Nicht im Versandumfang",p=>!p.member&&!p.csvMember]];
 const rows=list.filter(groups.find(g=>g[0]===scope)![2]);
 const policyUnavailable=people.some(p=>p.report?.currentVersion===null);
 const fresh=rows.filter(p=>(p.member||p.csvMember)&&p.mail==="NEW"&&!p.adulthood&&p.age!=="UNKNOWN"&&p.report?.currentVersion!==null);
 const filter=JSON.stringify([team,season,age,since,scope,query]);
 return <section className={s.panel}>
  <div className={s.tools}><h2>Versandcenter</h2><button type="button" aria-pressed={live} onClick={()=>watch(!live)}>Aktualisierung · {live?"jede Minute":"aus"}</button></div>
  <div className={s.tabs}>{tabs.map((t,i)=><button key={t} type="button" aria-pressed={tab===i} onClick={()=>view(i)}>{t}</button>)}</div>
  {policyUnavailable&&<p role="status">Keine eindeutige freigegebene Datenschutzerklärung vorhanden. Vorlage prüfen; Ersteinladungen und Erneuerungen bleiben zurückgestellt.</p>}
  {tab===3?<><Options/><Jobs/></>:<>
  <div className={s.tools}>
   <input type="search" aria-label="Name filtern" placeholder="Name suchen" value={query} onChange={e=>search(e.target.value)}/>
   <select aria-label="Saison" value={season} onChange={e=>{setSeason(e.target.value);setTeam("")}}><option value="">Alle Personen</option>{Array.from(seasons,([id,label])=><option key={id} value={id}>{label}</option>)}</select>
   <select aria-label="Team" value={team} onChange={e=>setTeam(e.target.value)}><option value="">Alle Teams</option>{Array.from(teams,([id,label])=><option key={id} value={id}>{label}</option>)}</select>
   <select aria-label="Alter" value={age} onChange={e=>setAge(e.target.value)}><option value="">Alle Altersgruppen</option><option value="ADULT">Erwachsene</option><option value="MINOR">Minderjährige</option><option value="UNKNOWN">Alter prüfen</option></select>
   <label>Eintritt ab <input type="date" value={since} onChange={e=>setSince(e.target.value)}/></label>
  </div>
  <div className={s.stats}>{groups.map(([key,label,test])=><button type="button" key={key} aria-pressed={scope===key} onClick={()=>{setScope(key);more(30);if(key==="fail"||key==="renew")view(1)}}><strong>{list.filter(test).length}</strong>{label}</button>)}</div>
  {tab===0?<><Bulk key={filter} people={fresh}/><details><summary>Einzelauswahl, Versandprüfung und bisherige Vorbereitungen</summary><div key={filter}>{renderBatch(rows)}</div></details></>:<>
  <p>{tab===2?"Eintritt gemäss aktiver Mitgliedschaft, sonst Erfassungsdatum. Bei Volljährigkeit und Versionswechsel zuerst prüfen.":"Die Saison filtert Teamzuordnungen. Antworten bleiben saisonübergreifend erhalten. Versand bestätigt keinen Posteingang."}</p>
  <p role="status">{feedback}</p>
  {rows.slice(0,limit).map(p=><details key={p.id}><summary><strong>{p.name}</strong> · {tab===2?p.joined+" · ":""}{status[p.report?.answer||p.mail||""]||"Prüfen"}{p.adulthood?" · Volljährigkeit prüfen":""}{p.report?.renewal?" · Version prüfen":""}</summary>
  {p.mail==="SENT"&&<button type="button" onClick={async()=>tell(p.name+" · "+(await checkDeliveryStatus(p.id)?"Zustellstatus aktualisiert.":"Keine neue Bestätigung verfügbar."))}>Zustellung prüfen</button>}
  {p.report?.failure&&<p role="status">Zustellung ungeklärt oder blockiert · {p.report.reason??"Versand prüfen"}. Kontakt bei der Person korrigieren und danach einzeln prüfen. Kein automatischer Neuversand.</p>}
  {(p.report?.renewal||p.adulthood)&&<p>Bisherige Version {p.report?.version?.slice(0,8)??"–"} · aktuell {p.report?.currentVersion?.slice(0,8)??"Freigabe prüfen"}. Bisherige Entscheidung bleibt erhalten.</p>}
  {p.report?.renewal&&p.report.answer==="GRANTED"&&<details><summary>Neue Erklärung einzeln prüfen</summary>{renderBatch([p])}</details>}
  <p>{p.report?.memberships.map(m=>m.name+" "+m.season).join(" · ")}</p>
  {p.report?.events.map((e,i)=><p key={i}>{new Date(e.at).toLocaleDateString("de-CH",{timeZone:"Europe/Zurich"})} · {e.kind} · {status[e.value]??e.value} · Version {e.version.slice(0,8)} {e.key?" · "+e.key.slice(0,8):""}</p>)}
  <a className="underline" href={"/dashboard/persons/"+encodeURIComponent(p.id)}>Person öffnen</a></details>)}
  {rows.length>limit&&<button type="button" onClick={()=>more(limit+30)}>Weitere anzeigen</button>}</>}
  </>}
 </section>
}

function Bulk({people}:{people:Recipient[]}){
 const [plans,setPlans]=useState<Plan[]>([]),[prepared,setPrepared]=useState<Plan[]>([]),[busy,setBusy]=useState(false),[message,notice]=useState(""),[when,setWhen]=useState(""),[confirmed,confirm]=useState(false);
 const stop=useRef(false);
 async function work(action:()=>Promise<void>){
  if(busy)return;
  setBusy(true);stop.current=false;
  try{await action()}catch{notice("Unterbrochen. Vor einem erneuten Versuch die bisherigen Vorbereitungen prüfen.")}finally{setBusy(false);confirm(false)}
 }
 async function check(){
  setPlans([]);setPrepared([]);
  const output:Plan[]=[];let held=0;
  async function inspect(batch:Recipient[]):Promise<boolean>{
   if(stop.current)return false;
   const selection=batch.map(p=>p.id);
   const result=await reviewConsentCampaignRecipients(selection);
   if(!result.ok)return false;
   const ready=result.review.rows.filter(r=>r.state==="READY");
   if(ready.length>25&&batch.length>1){const mid=Math.ceil(batch.length/2);return await inspect(batch.slice(0,mid))&&await inspect(batch.slice(mid))}
   held+=result.review.held;
   if(ready.length>25){held+=ready.length;return true}
   if(ready.length)output.push({selection,key:crypto.randomUUID(),fingerprint:result.review.fingerprint,contacts:ready.map(r=>r.subject.name+" → "+r.email)});
   notice(output.length+" Gruppen geprüft");return true;
  }
  const n=await runBatches(people,inspect,()=>stop.current);
  if(n===people.length)setPlans(output);
  notice(n+" von "+people.length+" Personen geprüft · "+held+" Kontakte zurückgestellt. "+(n!==people.length?"Prüfung unvollständig. Berechtigungen und Vorlage prüfen.":"Kein Versand."));
 }
 async function prepare(){
  const output:Plan[]=[];
  for(const p of plans){
   if(stop.current)break;
   const result=await prepareConsentCampaign({selection:p.selection,campaignKey:p.key,expectedFingerprint:p.fingerprint,firstOnly:true});
   if(!result.ok||result.recoveryOnly)break;
   output.push({...p,fingerprint:result.queue.fingerprint});
   notice(output.length+" Gruppen vorbereitet");
  }
  setPrepared(output.length===plans.length?output:[]);
  notice(output.length===plans.length?"Vorbereitet. Versand separat freigeben.":"Nicht vollständig vorbereitet. Versandstand aktualisieren und bestehende Gruppen prüfen.");
 }
 async function schedule(){
  if(!confirmed)return;
  if(!(await dispatchSettings())?.enabled){notice("Hintergrundversand deaktiviert. Keine Freigabe erteilt.");return}
  const due=when?new Date(when).getTime():Date.now();
  if(!Number.isFinite(due)||(when&&due<=Date.now())){notice("Bitte einen Zeitpunkt in der Zukunft wählen.");return}
  let count=0;
  const groups=prepared.length?prepared:plans;
  for(const p of groups){
   if(stop.current)break;
   if(!prepared.length){if(!when||!await scheduleFirstGroup(p.selection,p.key,p.fingerprint,due,true))break;count++;continue}
   const approved=await approveConsentCampaign({campaignKey:p.key,expectedFingerprint:p.fingerprint,requestKey:crypto.randomUUID(),confirmed:true});
   if(!approved.ok||!approved.sendingEnabled||!await queueDispatch(p.key,p.fingerprint,due,true))break;
   count++;
  }
  notice(count+" von "+groups.length+" Gruppen eingeplant. "+(count<groups.length?"Versandkonfiguration und Freigaben prüfen.":"Versandstand unter Rückmeldungen verfolgen."));
  setPrepared([]);setPlans([]);
 }
 return <div className={s.panel}>
  <h2>Ersteinladung · {people.length} Kontakte</h2>
  <p>Einladungen für Mitglieder ohne bisherigen Versand auswählen. Die Empfänger werden automatisch ermittelt; der Versand wird separat freigegeben.</p>
  <a className="inline-block font-semibold underline" href="#consent-contact-review">Versandbereitschaft anzeigen</a>
  <div className={s.tools}><button type="button" disabled={busy||!people.length} onClick={()=>work(check)}>{people.length} Empfänger auswählen</button>
  {busy&&<button type="button" onClick={()=>{stop.current=true}}>Nach dieser Gruppe stoppen</button>}</div>
  <p role="status">{message}</p>
  {plans.length>0&&<><details><summary>{plans.reduce((n,p)=>n+p.contacts.length,0)} Einladungen · Empfänger prüfen</summary>{plans.map(p=><p key={p.key} className="whitespace-pre-line">{p.contacts.join("\n")}</p>)}</details>
   {!prepared.length&&<button type="button" disabled={busy||!!when} onClick={()=>work(prepare)}>Alle geprüften Gruppen vorbereiten</button>}
   {!prepared.length&&
   <label>Später versenden (Ortszeit) <input type="datetime-local" disabled={busy} value={when} onChange={e=>{setWhen(e.target.value);confirm(false)}}/></label>}
   {(prepared.length>0||when)&&<>
   <SwitchToggle id="dispatch-confirmed" checked={confirmed} disabled={busy} onChange={confirm} label="Ich habe die Empfänger und Vorlage geprüft und gebe den Versand frei."/>
   <button disabled={!confirmed||busy} type="button" onClick={()=>work(schedule)}>{prepared.length?"Jetzt freigeben":"Termin verbindlich freigeben"}</button></>}
  </>}
 </div>
}
function Options(){
 const [days,setDays]=useState("7, 14, 21"),[onboarding,setOnboarding]=useState(false),[weekly,setWeekly]=useState(false),[automatic,setAutomatic]=useState(false),[reminders,setReminders]=useState(false),[msg,set]=useState("");
 const [available,enable]=useState(false);
 useEffect(()=>{let active=true;void dispatchSettings().then(o=>{if(!active)return;if(!o?.enabled){set("Automatik deaktiviert.");return}setDays(o.days.join(", "));setOnboarding(o.onboarding);setWeekly(o.weekly);setAutomatic(o.automaticReminders);setReminders(o.reminders);enable(true)});return()=>{active=false}},[]);
 return <div className={s.panel}><h2>Persönliche Aufgaben</h2><p>Test an meine Login-Adresse · Nur die Einleitung unterscheidet sich.</p><div className={s.tools}>{(["Mitglied","Eltern"] as const).map(a=><button key={a} type="button" onClick={async()=>set(await testDispatch(a)?a+" · Test versendet.":"Test nur im Live-System mit Versandberechtigung möglich.")}>Test · {a}</button>)}</div><p>Die Aufnahmeautomatik erstellt Entwürfe für neue Eintritte ab Aktivierung. Der Erstversand braucht eine Freigabe. Nur offene Einladungen ohne Antwort sind für Erinnerungen zulässig.</p>
 <SwitchToggle id="dispatch-onboarding" checked={onboarding} onChange={setOnboarding} label="Neue Mitglieder stündlich zur Prüfung vorbereiten und wöchentlich melden"/>
 <SwitchToggle id="dispatch-weekly" checked={weekly} onChange={setWeekly} label="Wochenbericht an meine Login-Adresse"/>
 <SwitchToggle id="dispatch-reminders" checked={reminders} onChange={setReminders} label="Erinnerungsvorschläge automatisch vorbereiten"/>
 {reminders&&<SwitchToggle id="dispatch-auto" checked={automatic} onChange={setAutomatic} label="Automatisch nach 7, 14 und 21 Tagen senden"/>}
 <label className="block">Tage nach Erstversand <input disabled={automatic&&reminders} value={automatic&&reminders?"7, 14, 21":days} onChange={e=>setDays(e.target.value)}/></label>
 <button type="button" disabled={!available} onClick={async()=>set(await saveDispatchOptions(automatic&&reminders?[7,14,21]:days.split(",").map(Number),weekly,reminders,onboarding,automatic&&reminders)?"Gespeichert":"Nicht gespeichert. Konfiguration und Intervalle prüfen.")}>Einstellungen speichern</button><p role="status">{msg}</p></div>
}

function Jobs(){
 const [jobs,update]=useState<Awaited<ReturnType<typeof myDispatchJobs>>>([]);
 useEffect(()=>{void myDispatchJobs().then(update)},[]);
 return <section className={s.panel}><h2>Meine Versandtermine</h2>
 {!jobs.length&&<p>Keine aktiven Termine sichtbar.</p>}
 {jobs.map(j=><div key={j.campaign} className={s.tools}>{new Date(j.due).toLocaleString("de-CH")} · {j.campaign.slice(0,8)} · {j.state==="QUEUED"?"Geplant":j.state==="RUNNING"?"Läuft":"Prüfen"}
 {j.state==="QUEUED"&&<button type="button" onClick={async()=>update(await myDispatchJobs(j.campaign))}>Termin stornieren</button>}</div>)}</section>
}
