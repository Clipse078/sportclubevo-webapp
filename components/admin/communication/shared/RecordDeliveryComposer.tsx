"use client";

import { type ComponentProps, useContext, useEffect, useRef, useState } from "react";
import { SceCheckbox } from "@/components/sce/forms/SceCheckbox";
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
  files: DocumentInfo[]; isReply: boolean; confirmation: string; expiresAt: number;
};
type Counts = { total: number; accepted: number; unclaimed: number; unresolved: number };
type Result = Preview | ({ kind: "ACCEPTED" | "STATUS_ONLY" | "CHECK_STATUS" } & Counts)
  | { kind: "REJECTED" | "UNAVAILABLE" | "UNKNOWN"; accessDenied?: boolean };
type Command = (input: Draft & ({ action: "PREVIEW" | "STATUS" } | { action: "SEND"; confirmation: string })) => Promise<Result>;
type Props = Pick<Composer, "children" | "loadRecipients" | "maxRecipients"> & {
  command: Command;
  documents?: readonly DocumentChoice[];
};

const button = "min-h-11 rounded-lg border border-[var(--border)] px-3 py-2 text-sm font-medium hover:bg-[var(--surface-2)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sce-primary)] disabled:opacity-60";
const failure = {ok:false, message:"Die Nachricht konnte nicht bestätigt werden. Bitte Adressen und Anhänge erneut prüfen."} as const;

function sameFile(a: DocumentInfo, b: DocumentInfo) {
  return a.filename === b.filename && a.contentType === b.contentType && a.sizeBytes === b.sizeBytes;
}
function fileLabel(file: DocumentInfo) {
  return file.filename+" · "+Math.ceil(file.sizeBytes/1024)+" KB";
}

// Opt-in adapter for an authorized record. No default command, route,
// storage access or mailer. Supply only scoped, already scanned choices.
// Mount per actor, tenant and record inside the record access boundary.
export function RecordDeliveryComposer({ command, documents = [], ...props }: Props) {
  const close = useContext(RecordAccessContext);
  // A late denial remains authoritative even after a timeout or a newer check.
  const checked: Command = async input => {
    const result = await command(input);
    if (result.kind === "REJECTED" && result.accessDenied) close?.();
    return result;
  };
  const [selected,setSelected] = useState<DocumentChoice[]>([]);
  const fields = (documents.length || selected.length) ? <fieldset className="min-w-0 lg:col-span-2">
    <legend className="text-sm font-semibold">Dokumente teilen · {selected.length} ausgewählt</legend>
    <p className="text-xs text-[var(--text-2)]">Alle ausgewählten Adressen erhalten diese Anhänge.</p>
    {documents.map(file => <label key={file.id} className="flex min-h-11 items-center gap-3 px-2 py-1 text-sm focus-within:outline-2 focus-within:outline-[var(--sce-primary)]">
      <SceCheckbox checked={selected.some(item=>item.id===file.id && sameFile(item,file))}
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
  return <RecordMessageComposer {...props} deliveryOptions={{fields,dirty:!!selected.length,reset:()=>setSelected([])}}
    reviewDraft={async message=>{
      if (selected.length > MAX_COMMUNICATION_ATTACHMENTS_PER_MESSAGE ||
          selected.some(file=>!Number.isSafeInteger(file.sizeBytes) || file.sizeBytes <= 0 ||
            file.sizeBytes > MAX_COMMUNICATION_ATTACHMENT_SIZE_BYTES ||
            !documents.some(current=>current.id===file.id && sameFile(current,file))) ||
          selected.reduce((sum,file)=>sum+file.sizeBytes,0) > MAX_COMMUNICATION_ATTACHMENT_TOTAL_BYTES) return failure;
      const draft = {...message,draftId:crypto.randomUUID(),attachmentIds:selected.map(file=>file.id)};
      const review = await checked({...draft,action:"PREVIEW"});
      // The base composer also compares exact text, subject and recipients
      // before mounting the confirmation. Never infer a sender locally.
      if (review.kind!=="PREVIEW" || !review.from.trim() || review.isReply!==!!draft.replyToMessageId ||
          !Number.isSafeInteger(review.expiresAt) || review.expiresAt<=Date.now() ||
          !/^\d{13}\.[a-f0-9]{64}$/.test(review.confirmation) ||
          !review.confirmation.startsWith(review.expiresAt+".") ||
          review.files.length!==selected.length || review.files.some((file,i)=>!sameFile(file,selected[i]!))) return failure;
      return {ok:true, recipients:review.recipients,subject:review.subject,bodyText:review.bodyText,
        nextStep:(edit,complete)=><Confirmation key={draft.draftId} command={checked}
          draft={draft} review={review} edit={edit} complete={complete} />};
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

function Confirmation({ command, draft, review, edit, complete }: {
  command: Command; draft: Draft; review: Preview; edit: () => void; complete: () => void;
}) {
  const panel=useRef<HTMLDivElement>(null);
  const outcome=useRef<HTMLParagraphElement>(null);
  const locked=useRef(false);
  const attempted=useRef(false);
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
    <p>Von · {review.from}</p>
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
      {phase==="ready" ? <>
        <button type="button" className={button} onClick={()=>{if(!attempted.current)edit();}}>Zurück zum Entwurf</button>
        <button type="button" className={button+" border-[var(--sce-primary)] font-semibold"}
          disabled={expired} onClick={()=>void run("SEND")}>{review.isReply?"Antwort":"Nachricht"} jetzt senden</button>
      </> : accepted ? <button type="button" className={button} onClick={complete}>Fertig</button> :
        <button type="button" className={button} disabled={phase!=="result"} onClick={()=>void run("STATUS")}>Nur Status prüfen</button>}
    </div>
  </div>;
}
