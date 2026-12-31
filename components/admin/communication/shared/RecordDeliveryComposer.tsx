"use client";

import { type ComponentProps, useContext, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { NativeSwitch } from "@/components/ui/SwitchToggle";
import {
  MAX_COMMUNICATION_ATTACHMENT_SIZE_BYTES, MAX_COMMUNICATION_ATTACHMENTS_PER_MESSAGE,
  MAX_COMMUNICATION_ATTACHMENT_TOTAL_BYTES,
} from "@/lib/communication/attachment-constants";
import { RecordAccessContext, RecordMessageComposer } from "./RecordMessageComposer";

type Composer = ComponentProps<typeof RecordMessageComposer>;
type Draft = Parameters<Composer["reviewDraft"]>[0] & { draftId: string; attachmentIds: string[] };
type DocumentInfo = { filename: string; contentType: string; sizeBytes: number };
type DocumentChoice = DocumentInfo & { id: string };
type Preview = {
  kind: "PREVIEW"; from: string; subject: string; bodyText: string; recipients: string[];
  files: DocumentInfo[]; isReply: boolean; confirmation: string; statusReceipt: string; expiresAt: number;
};
type Counts = { total: number; accepted: number; unclaimed: number; unresolved: number };
type Result = Preview | ({ kind: "ACCEPTED" | "STATUS_ONLY" | "CHECK_STATUS" } & Counts)
  | { kind: "REJECTED" | "UNAVAILABLE" | "UNKNOWN"; accessDenied?: boolean };
type Command = (input: Draft & ({ action: "PREVIEW" | "STATUS" } | { action: "SEND"; confirmation: string })) => Promise<Result>;
type Props = Pick<Composer, "children" | "loadRecipients" | "maxRecipients" | "recordContext"> & {
  command: Command;
  recovery: Recovery;
  upload?: (draft: Parameters<Composer["reviewDraft"]>[0], data: FormData) => Promise<DocumentChoice | null>;
  documents?: readonly DocumentChoice[];
};

const button = "min-h-11 rounded-lg border border-[var(--border)] px-3 py-2 text-sm font-medium hover:bg-[var(--surface-2)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sce-primary)] disabled:opacity-60";
const failure = {ok:false, message:"Die Versandprüfung ist fehlgeschlagen. Es wurde keine E-Mail gesendet."} as const;

function sameFile(a: DocumentInfo, b: DocumentInfo) {
  return a.filename === b.filename && a.contentType === b.contentType && a.sizeBytes === b.sizeBytes;
}
function fileLabel(file: DocumentInfo) {
  return file.filename+" · "+Math.ceil(file.sizeBytes/1024)+" KB";
}

type Pending = { draftId:string; total:number; statusReceipt:string; replyToMessageId?:string };
type Recovery = { namespace:string; recover:(handle:Pending)=>Promise<Result> };
const storageKey=(namespace:string)=>"sce.record.pending.v1."+namespace;

// The browser is untrusted. Persist only an opaque lookup receipt and
// correlation ids. Never store the command, confirmation, text or addresses.
function readHandle(value:string): Pending | null {
  try {
    if(value.length>512) return null;
    const data=JSON.parse(value);
    if(!data || typeof data!=="object" || Array.isArray(data) ||
      Object.keys(data).some(key=>!["draftId","total","statusReceipt","replyToMessageId"].includes(key)) ||
      typeof data.draftId!=="string" || !/^[a-f0-9-]{36}$/.test(data.draftId) ||
      !Number.isSafeInteger(data.total) || data.total<1 || data.total>25 ||
      typeof data.statusReceipt!=="string" || !/^s1\.\d{13}\.[a-f0-9]{64}$/.test(data.statusReceipt) ||
      (data.replyToMessageId!==undefined && (data.total!==1 ||
        typeof data.replyToMessageId!=="string" || !/^record-inbound-[a-f0-9]{64}$/.test(data.replyToMessageId)))) return null;
    return data;
  } catch {return null}
}

function remember(key:string,raw:string) {
  try {
    if(!readHandle(raw) || sessionStorage.getItem(key)!==null) return false;
    sessionStorage.setItem(key,raw);
    return sessionStorage.getItem(key)===raw;
  } catch {return false}
}
function forget(key:string,raw:string) {
  try {
    if(sessionStorage.getItem(key)===raw) sessionStorage.removeItem(key);
    return sessionStorage.getItem(key)===null;
  } catch {return false}
}

export function RecordDeliveryComposer(props:Props) {
  return <DeliveryScope key={props.recovery.namespace} {...props}/>;
}

const STORAGE_BLOCKED = Symbol("record-recovery-unavailable");
type RecoverySnapshot = string | null | typeof STORAGE_BLOCKED;
function readRecoverySnapshot(namespace:string): RecoverySnapshot {
  if(!/^[a-f0-9]{64}$/.test(namespace)) return STORAGE_BLOCKED;
  try { return sessionStorage.getItem(storageKey(namespace)); }
  catch { return STORAGE_BLOCKED; }
}
function subscribeRecovery(onChange:()=>void) {
  window.addEventListener("storage",onChange);
  return ()=>window.removeEventListener("storage",onChange);
}
const serverRecoverySnapshot=()=>undefined;

function DeliveryScope(props:Props) {
  const snapshot=useSyncExternalStore<RecoverySnapshot|undefined>(
    subscribeRecovery,()=>readRecoverySnapshot(props.recovery.namespace),serverRecoverySnapshot,
  );
  if(snapshot===undefined) return <p role="status">Versandstatus wird geladen …</p>;
  return <RecoveryState {...props} initialSnapshot={snapshot}/>;
}

function RecoveryState({initialSnapshot,...props}:Props&{initialSnapshot:RecoverySnapshot}) {
  const key=storageKey(props.recovery.namespace);
  // Keep the mount's recovery decision stable. The active editor owns the
  // in-flight confirmation; its own storage write must not unmount it.
  // remember()/forget() still validate the exact current receipt atomically.
  const [pending,setPending]=useState(initialSnapshot);
  if(pending===STORAGE_BLOCKED) return <>
    <p role="alert">Versand gesperrt. Der Versandstatus kann in diesem Tab nicht gesichert werden.</p>
    {props.children}
  </>;
  if(pending===null) return <DeliveryEditor {...props}/>;
  return <>
    <Restored raw={pending} recovery={props.recovery} finish={()=>{
      if(forget(key,pending)) setPending(null);
      else setPending(STORAGE_BLOCKED);
    }}/>
    {props.children}
  </>;
}

function Restored({raw,recovery,finish}:{raw:string;recovery:Recovery;finish:()=>void}) {
  const handle=readHandle(raw);
  const close=useContext(RecordAccessContext);
  const [checking,setChecking]=useState(false);
  const [checked,setChecked]=useState(false);
  const [confirm,setConfirm]=useState(false);
  const [expired,setExpired]=useState(false);
  const [counts,setCounts]=useState<Counts|null>(null);
  const locked=useRef(false);
  const accepted=!!counts && counts.accepted===counts.total;
  const until=Number(handle?.statusReceipt.slice(3,16));
  useEffect(()=>{
    if(!Number.isFinite(until)) return;
    const timer=setTimeout(()=>setExpired(true),Math.max(0,Math.min(86_400_000,until-Date.now())));
    return ()=>clearTimeout(timer);
  },[until]);
  async function inspect() {
    if(!handle || locked.current || accepted || expired || Date.now()>=until) return;
    locked.current=true;
    setChecking(true);
    setConfirm(false);
    let timer:ReturnType<typeof setTimeout>|undefined;
    try {
      const result=await Promise.race([
        recovery.recover(handle).then(value=>{
          if(value.kind==="REJECTED" && value.accessDenied) close?.();
          return value;
        }),
        new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(new Error("Status timeout")),15_000)}),
      ]);
      setCounts(countsFor(result,handle.total,true));
    } catch {setCounts(null)}
    finally {
      clearTimeout(timer);
      locked.current=false;
      setChecking(false);
      setChecked(true);
    }
  }
  return <section aria-label="Offener Versand" className="min-w-0 space-y-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3 text-sm text-[var(--foreground)] [overflow-wrap:anywhere]">
    <h3 className="font-semibold">Vorherige Nachricht</h3>
    <p role="status" aria-atomic="true">{checking?"Status wird geprüft …":
      accepted?"Vom E-Mail-Dienst angenommen. Die Zustellung ist noch nicht bestätigt.":
      !handle || expired?"Statusprüfung nicht mehr verfügbar. Bitte Verlauf prüfen und nicht erneut senden.":
      counts ? counts.accepted+" von "+counts.total+" angenommen · "+counts.unresolved+" ungeklärt · "+counts.unclaimed+" ausstehend" :
      checked?"Keine Bestätigung. Bitte nicht erneut senden.":"Versandstatus offen. Es wird nichts erneut gesendet."}</p>
    {accepted ? <button type="button" className={button} onClick={finish}>Fertig</button> : confirm ?
      <div className="flex flex-wrap gap-2">
        <p className="w-full">Das Ausblenden stoppt keinen Versand. Prüfe den Verlauf, bevor du eine neue Nachricht verfasst.</p>
        <button type="button" className={button} onClick={()=>setConfirm(false)}>Abbrechen</button>
        <button type="button" className={button} onClick={finish}>Hinweis in diesem Tab entfernen</button>
      </div> : <div className="flex flex-wrap gap-2">
        {handle && !expired && <button type="button" className={button} aria-disabled={checking}
          onClick={()=>void inspect()}>Nur Status prüfen</button>}
        <button type="button" className={button} disabled={checking} onClick={()=>{if(!locked.current)setConfirm(true)}}>Hinweis ausblenden</button>
      </div>}
  </section>;
}

// Opt-in adapter for an authorized record. No default command, route,
// storage access or mailer. Supply only scoped, already scanned choices.
// Mount per actor, tenant and record inside the record access boundary.
function DeliveryEditor({ command, recovery, upload, documents = [], ...props }: Props) {
  const close = useContext(RecordAccessContext);
  // A late denial remains authoritative even after a timeout or a newer check.
  const checked: Command = async input => {
    const result = await command(input);
    if (result.kind === "REJECTED" && result.accessDenied) close?.();
    return result;
  };
  const [selected,setSelected] = useState<DocumentChoice[]>([]);
  const [uploads,setUploads] = useState<File[]>([]);
  const fields = (upload || documents.length || selected.length) ? <fieldset className="min-w-0 lg:col-span-2">
    <legend className="text-sm font-semibold">Dokumente teilen · {selected.length+uploads.length} ausgewählt</legend>
    <p className="text-xs text-[var(--text-2)]">Alle ausgewählten Adressen erhalten diese Anhänge.</p>
    {upload && <label className="block space-y-1 py-2 text-sm">
      <span>Anhänge auswählen · max. 850 KB pro Datei</span>
      <input type="file" multiple className="block w-full min-w-0 text-sm"
        onChange={event=>{setUploads(Array.from(event.target.files ?? [])); event.target.value="";}} />
    </label>}
    {uploads.map((file,i)=><button key={i} type="button" className={button+" max-w-full [overflow-wrap:anywhere]"}
      onClick={()=>setUploads(previous=>previous.filter((_,index)=>index!==i))}>{file.name} · Entfernen</button>)}
    {documents.map(file => <label key={file.id} className="flex min-h-11 items-center gap-3 px-2 py-1 text-sm focus-within:outline-2 focus-within:outline-[var(--sce-primary)]">
      <NativeSwitch checked={selected.some(item=>item.id===file.id && sameFile(item,file))}
        onChange={event=>{
          const checked=event.target.checked;
          setSelected(previous=>{
            const rest=previous.filter(item=>item.id!==file.id);
            return checked ? [...rest,file] : rest;
          });
        }} />
      <span className="min-w-0 [overflow-wrap:anywhere]">{fileLabel(file)}</span>
    </label>)}
    {!!selected.length && <button type="button" className={button} onClick={()=>setSelected([])}>Anhänge entfernen</button>}
  </fieldset> : null;
  return <RecordMessageComposer {...props} deliveryOptions={{fields,dirty:!!(selected.length || uploads.length),reset:()=>{setSelected([]);setUploads([])}}}
    reviewDraft={async message=>{
      if (uploads.some(file=>file.size>850000 || !file.size) || selected.length + uploads.length > MAX_COMMUNICATION_ATTACHMENTS_PER_MESSAGE ||
          selected.some(file=>!Number.isSafeInteger(file.sizeBytes) || file.sizeBytes <= 0 ||
            file.sizeBytes > MAX_COMMUNICATION_ATTACHMENT_SIZE_BYTES ||
            !documents.some(current=>current.id===file.id && sameFile(current,file))) ||
          selected.reduce((sum,file)=>sum+file.sizeBytes,0) + uploads.reduce((sum,file)=>sum+file.size,0) > MAX_COMMUNICATION_ATTACHMENT_TOTAL_BYTES) return failure;
      const choices = [...selected];
      for (const file of uploads) {
        const data = new FormData();
        data.set("document",file);
        const scanned = await upload?.(message,data);
        if (!scanned || scanned.sizeBytes!==file.size) return {...failure,message:"Anhang konnte nicht geprüft werden. Bitte Dateityp und Grösse prüfen."};
        choices.push(scanned);
      }
      const draft = {...message,draftId:crypto.randomUUID(),attachmentIds:choices.map(file=>file.id)};
      const review = await checked({...draft,action:"PREVIEW"});
      // The base composer also compares exact text, subject and recipients
      // before mounting the confirmation. Never infer a sender locally.
      if (review.kind!=="PREVIEW" || !review.from.trim() || review.isReply!==!!draft.replyToMessageId ||
          !Number.isSafeInteger(review.expiresAt) || review.expiresAt<=Date.now() ||
          !/^\d{13}\.[a-f0-9]{64}$/.test(review.confirmation) ||
          !review.confirmation.startsWith(review.expiresAt+".")) return failure;
      if (review.files.length!==choices.length || review.files.some((file,i)=>!sameFile(file,choices[i]!))) {
        return {ok:false,message:"Die Dateiauswahl hat sich geändert. Bitte Anhänge erneut prüfen."};
      }
      const raw=JSON.stringify({draftId:draft.draftId,total:review.recipients.length,
        statusReceipt:review.statusReceipt,replyToMessageId:draft.replyToMessageId});
      if(!readHandle(raw) || Number(review.statusReceipt.slice(3,16))<=review.expiresAt) return failure;
      return {ok:true, recipients:review.recipients,subject:review.subject,bodyText:review.bodyText,
        nextStep:(edit,complete)=><Confirmation key={draft.draftId} command={checked}
          draft={draft} review={review} edit={edit} complete={complete}
          pendingKey={storageKey(recovery.namespace)} raw={raw} />};
    }} />;
}

function countsFor(result: Result, expected: number, statusOnly: boolean): Counts | null {
  if (!("total" in result) || (statusOnly && result.kind!=="STATUS_ONLY") ||
      !["ACCEPTED","STATUS_ONLY","CHECK_STATUS"].includes(result.kind)) return null;
  const {total,accepted,unresolved,unclaimed}=result;
  if (total!==expected || ![accepted,unresolved,unclaimed].every(n=>Number.isSafeInteger(n) && n>=0) ||
      accepted+unresolved+unclaimed!==total || (result.kind==="ACCEPTED" && accepted!==total) ||
      (result.kind==="CHECK_STATUS" && accepted===total)) return null;
  return {total,accepted,unresolved,unclaimed};
}

function Confirmation({ command, draft, review, edit, complete, pendingKey, raw }: {
  pendingKey:string; raw:string;
  command: Command; draft: Draft; review: Preview; edit: () => void; complete: () => void;
}) {
  const panel=useRef<HTMLDivElement>(null);
  const outcome=useRef<HTMLParagraphElement>(null);
  const locked=useRef(false);
  const attempted=useRef(false);
  const [storageError,setStorageError]=useState(false);
  const [phase,setPhase]=useState<"ready"|"sending"|"checking"|"result">("ready");
  const [expired,setExpired]=useState(false);
  const [counts,setCounts]=useState<Counts|null>(null);
  const accepted=!!counts && counts.total===counts.accepted;
  useEffect(()=>{
    panel.current?.focus();
    const timer=setTimeout(()=>setExpired(true), Math.max(0,review.expiresAt-Date.now()));
    return ()=>clearTimeout(timer);
  },[review]);
  async function run(action:"SEND"|"STATUS") {
    const statusOnly=action==="STATUS";
    if (locked.current || attempted.current!==statusOnly || accepted) return;
    if (!statusOnly && Date.now()>=review.expiresAt) {
      setExpired(true);
      return;
    }
    if(!statusOnly && !remember(pendingKey,raw)) {
      setStorageError(true);
      return;
    }
    locked.current=true;
    // The first activation consumes the send intent synchronously. Neither
    // a timeout nor a fresh status result can ever arm this draft again.
    attempted.current=true;
    outcome.current?.focus();
    setPhase(statusOnly?"checking":"sending");
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const result=await Promise.race([
        statusOnly ? command({...draft,action:"STATUS"}) :
          command({...draft,action:"SEND",confirmation:review.confirmation}),
        new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(new Error("Unknown outcome")),15_000);}),
      ]);
      setCounts(countsFor(result,review.recipients.length,statusOnly));
    } catch {
      setCounts(null);
    } finally {
      clearTimeout(timer);
      setPhase("result");
      locked.current=false;
    }
  }
  return <div ref={panel} role="region" tabIndex={-1} aria-label="Versand prüfen"
    className="min-w-0 max-w-5xl space-y-3 scroll-mt-24 rounded-xl border border-[var(--border)] p-3 text-sm text-[var(--foreground)] [overflow-wrap:anywhere] focus-visible:outline-2 focus-visible:outline-[var(--sce-primary)]">
    <h3 className="rounded-lg bg-[var(--surface-2)] px-3 py-2 font-semibold [[data-sce-theme=white]_&]:bg-[linear-gradient(110deg,var(--surface),var(--sce-primary-light))] forced-colors:bg-none!">{review.isReply?"Externe Antwort":"Externe Nachricht"}</h3>
    <p className="min-w-0 [overflow-wrap:anywhere]"><span className="font-medium">Von </span>{review.from}</p>
    {review.from.includes(".sponsoring@mail.sportclubevo.com") && (
      <p className="text-sm">E-Mail-Design · Copper Light 2 · SportClubEvo by Tulip Digital</p>
    )}
    <p className="text-sm">Für Antworten bitte die Antwortfunktion der E-Mail verwenden.</p>
    <p>Einzelversand an {review.recipients.length} {review.recipients.length===1?"Adresse":"Adressen"}</p>
    <ul className="divide-y divide-[var(--border)]">{review.recipients.map(email=><li className="py-1" key={email}>{email}</li>)}</ul>
    <div className="space-y-2 border-t border-[var(--border)] pt-3">
      <p className="font-semibold">{review.subject}</p>
      <p className="whitespace-pre-wrap">{review.bodyText}</p>
    </div>
    {review.files.length>0 && <ul aria-label="Anhänge für alle Empfänger" className="border-t border-[var(--border)] pt-3">
      <li className="font-semibold" role="presentation">Anhänge für alle Empfänger · {review.files.length}</li>
      {review.files.map((file,i)=><li key={draft.attachmentIds[i]}>{fileLabel(file)}</li>)}
    </ul>}
    <p ref={outcome} role="status" tabIndex={-1} aria-atomic="true" className="scroll-mt-24 text-sm font-medium focus-visible:outline-2 focus-visible:outline-[var(--sce-primary)]">
      {phase==="ready" ? expired?"Die Bestätigung ist abgelaufen. Bitte erneut prüfen.":"Noch nicht gesendet." :
        phase==="sending" ? "Versand läuft …" : phase==="checking" ? "Status wird geprüft …" :
        accepted ? "Vom E-Mail-Dienst angenommen. Die Zustellung ist noch nicht bestätigt." :
        <>{counts && <span className="block">{counts.accepted} von {counts.total} angenommen · {counts.unresolved} ungeklärt · {counts.unclaimed} ausstehend</span>}
          Versandstatus offen. Bitte Status prüfen und nicht erneut senden.</>}
    </p>
    <div className="flex flex-wrap gap-2">
      {storageError && <p role="alert" className="w-full">Versandstatus kann nicht gesichert werden. Prüfe den Verlauf und die Tab-Einstellungen.</p>}
      {phase==="ready" ? <>
        <button type="button" className={button} onClick={()=>{if(!attempted.current)edit();}}>Zurück zum Entwurf</button>
        <button type="button" className={button+" border-[var(--sce-primary)] font-semibold"}
          disabled={expired || storageError} onClick={()=>void run("SEND")}>{review.isReply?"Antwort":"Nachricht"} jetzt senden</button>
      </> : accepted ? <button type="button" className={button} onClick={()=>{if(forget(pendingKey,raw))complete();else setStorageError(true)}}>Fertig</button> :
        <button type="button" className={button} disabled={phase!=="result"} onClick={()=>void run("STATUS")}>Nur Status prüfen</button>}
    </div>
  </div>;
}
