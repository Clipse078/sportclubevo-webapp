"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { SceCheckbox } from "@/components/sce/forms/SceCheckbox";
import { MAX_EMAIL_BODY_LENGTH, MAX_EMAIL_SUBJECT_LENGTH } from "@/lib/communication/constants";

type Candidate = { email: string; labels: string[] };
type Failure = { ok: false; message: string };
type Draft = { selectedEmails: string[]; subject: string; bodyText: string };
type Review = { ok: true; recipients: string[]; subject: string; bodyText: string };
type Props = {
  loadRecipients: () => Promise<Failure | { ok: true; candidates: Candidate[]; excludedCount: number }>;
  reviewDraft: (draft: Draft) => Promise<Failure | Review>;
  maxRecipients: number;
};

const PAGE_SIZE = 20;
const action = "inline-flex min-h-11 min-w-0 items-center justify-center rounded-lg border border-[var(--border)] px-3 py-2 text-sm font-medium text-[var(--foreground)] hover:bg-[var(--surface-2)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sce-primary)] disabled:opacity-50";
const field = "w-full min-w-0 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--foreground)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sce-primary)]";

export function RecordMessageComposer({ loadRecipients, reviewDraft, maxRecipients }: Props) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [candidates, setCandidates] = useState<Candidate[] | null>(null);
  const [excludedCount, setExcludedCount] = useState(0);
  const [selected, setSelected] = useState<string[]>([]);
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const [subject, setSubject] = useState("");
  const [bodyText, setBodyText] = useState("");
  const [busy, setBusy] = useState<"load" | "review" | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [review, setReview] = useState<Review | null>(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const discardTrigger = useRef<HTMLButtonElement>(null);
  const cancelDiscardButton = useRef<HTMLButtonElement>(null);
  const subjectField = useRef<HTMLInputElement>(null);
  const restoreDiscardFocus = useRef(false);
  useEffect(() => {
    if (confirmDiscard) cancelDiscardButton.current?.focus();
    else if (restoreDiscardFocus.current) {
      restoreDiscardFocus.current = false;
      discardTrigger.current?.focus();
    }
  }, [confirmDiscard]);
  const dirty = Boolean(subject || bodyText || selected.length);
  // This is an in-memory draft, not a persisted message or a send authorization.
  // Register only while dirty so clean pages keep normal browser navigation.
  // Browser-native warning covers reload/close; client-side route transitions
  // may not trigger it. No message text is written to browser storage.
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  // Synchronous lock prevents two fast activations before a React render.
  const inFlight = useRef(false);

  async function reload() {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy("load");
    setNotice("");
    setReview(null);
    setError("");
    try {
      const result = await loadRecipients();
      if (!result.ok) {
        setCandidates(null);
        setError(result.message);
        return;
      }
      setCandidates(result.candidates);
      const eligible = new Set(result.candidates.map(candidate => candidate.email));
      const retained = selected.filter(email => eligible.has(email));
      setSelected(retained);
      if (retained.length !== selected.length) setNotice("Nicht mehr zulässige Adressen wurden aus der Auswahl entfernt.");
      setExcludedCount(result.excludedCount);
      setPage(0);
    } catch {
      setCandidates(null);
      setError("Adressen konnten nicht geladen werden. Bitte erneut versuchen.");
    } finally {
      inFlight.current = false;
      setBusy(null);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current || confirmDiscard || !candidates || !selected.length || !subject.trim() || !bodyText.trim()) return;
    inFlight.current = true;
    setBusy("review");
    setReview(null);
    setError("");
    try {
      const result = await reviewDraft({ selectedEmails: [...selected], subject, bodyText });
      if (result.ok) {
        const expected = [...selected].sort();
        const actual = [...result.recipients].sort();
        if (actual.length !== expected.length || actual.some((email, index) => email !== expected[index])) {
          setError("Empfängerauswahl konnte nicht bestätigt werden. Bitte erneut prüfen.");
        } else setReview(result);
      } else setError(result.message);
    } catch {
      setError("Nachricht konnte nicht geprüft werden. Dein Entwurf bleibt erhalten.");
    } finally {
      inFlight.current = false;
      setBusy(null);
    }
  }

  function toggle(email: string) {
    setReview(null);
    setError("");
    setNotice("");
    setSelected(current => current.includes(email) ? current.filter(item => item !== email)
      : current.length < maxRecipients ? [...current, email] : current);
  }

  function discardDraft() {
    if (inFlight.current) return;
    setSubject("");
    setBodyText("");
    setSelected([]);
    setQuery("");
    setPage(0);
    setReview(null);
    setNotice("");
    setError("");
    setConfirmDiscard(false);
    subjectField.current?.focus();
  }

  const search = query.trim().toLocaleLowerCase("de-CH");
  const filtered = (candidates ?? []).filter(candidate =>
    !search || [candidate.email, ...candidate.labels].some(value => value.toLocaleLowerCase("de-CH").includes(search)));
  const lastPage = Math.max(0, Math.ceil(filtered.length / PAGE_SIZE) - 1);
  const currentPage = Math.min(page, lastPage);
  const visible = filtered.slice(currentPage * PAGE_SIZE, (currentPage + 1) * PAGE_SIZE);
  const canReview = Boolean(candidates && selected.length && subject.trim() && bodyText.trim() && !busy && !confirmDiscard);

  return <div className="min-w-0 rounded-xl border border-[var(--border)] bg-[var(--surface)]">
    <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 p-3">
      <button type="button" className={action} aria-expanded={open} aria-controls={id+"-composer"}
        onClick={() => { setOpen(!open); setConfirmDiscard(false); if (!open && candidates === null) void reload(); }}>
        {open ? "Entwurf einklappen" : "Nachricht verfassen"}
      </button>
      {dirty && <span className="text-xs text-[var(--text-2)]">Entwurf nicht gespeichert{!open && selected.length>0 ? " · "+selected.length+" ausgewählt" : ""}</span>}
    </div>
    <div id={id+"-composer"} hidden={!open} className="min-w-0 border-t border-[var(--border)] p-3 sm:p-4">
      <form className="min-w-0 max-w-5xl space-y-4" onSubmit={submit}>
        <p className="text-sm text-[var(--text-2)]">Externe Nachricht · Diese Vorschau prüft deinen Entwurf. Anhänge und Versand sind noch nicht freigegeben.</p>
        {error && <p role="alert" className="min-w-0 text-sm font-medium text-[var(--foreground)] [overflow-wrap:anywhere]">{error}</p>}
        <fieldset disabled={!!busy} className="grid min-w-0 grid-cols-1 gap-4 items-start lg:grid-cols-2">
          <legend className="sr-only">Nachrichtenentwurf</legend>
          <div className="min-w-0 space-y-4">
          <div className="space-y-1">
            <label htmlFor={id+"-subject"} className="block text-sm font-medium">Betreff</label>
            <input ref={subjectField} id={id+"-subject"} className={field+" min-h-11"} required maxLength={MAX_EMAIL_SUBJECT_LENGTH} value={subject}
              onChange={event=>{setSubject(event.target.value);setReview(null);}} />
          </div>
          <div className="space-y-1">
            <label htmlFor={id+"-body"} className="block text-sm font-medium">Nachricht</label>
            <textarea id={id+"-body"} className={field+" min-h-28 lg:min-h-72 resize-y"} required maxLength={MAX_EMAIL_BODY_LENGTH} value={bodyText}
              onChange={event=>{setBodyText(event.target.value);setReview(null);}} rows={4} />
          </div>
          </div>
          <div className="min-w-0 space-y-3">
          <h3 className="text-sm font-semibold text-[var(--foreground)]">Empfänger</h3>
          <div className="flex flex-wrap items-center gap-2">
            <span aria-live="polite" className="min-w-0 flex-1 basis-28 text-sm tabular-nums text-[var(--text-2)]">{selected.length} von max. {maxRecipients} ausgewählt</span>
            {!!selected.length && <button type="button" className={action} onClick={()=>{setSelected([]);setReview(null);setError("");setNotice("");}}>Auswahl leeren</button>}
            <button type="button" className={action} onClick={()=>void reload()}>Adressen neu laden</button>
          </div>
          {notice && <p role="status" className="text-sm text-[var(--text-2)]">{notice}</p>}
          {selected.length>0 && <details className="min-w-0 rounded-lg border border-[var(--border)] px-3">
            <summary className="min-h-11 cursor-pointer py-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-[var(--sce-primary)]">Ausgewählte Adressen anzeigen</summary>
            <ul className="max-h-48 divide-y divide-[var(--border)] overflow-y-auto" aria-label="Ausgewählte Adressen">
              {selected.map(email=><li key={email} className="flex min-w-0 items-center gap-2 py-1">
                <span className="min-w-0 flex-1 text-sm [overflow-wrap:anywhere]">{email}</span>
                <button type="button" className={action} aria-label={email+" aus Auswahl entfernen"} onClick={()=>toggle(email)}>Entfernen</button>
              </li>)}
            </ul>
          </details>}
          {candidates !== null && <>
            <label htmlFor={id+"-search"} className="block text-sm font-medium">Adressen suchen</label>
            <input id={id+"-search"} type="search" className={field+" min-h-11"} value={query} onChange={event=>{setQuery(event.target.value);setPage(0);}} placeholder="Name oder E-Mail" />
            {excludedCount>0 && <p className="text-xs text-[var(--text-2)]">{excludedCount} {excludedCount===1?"Adresse ist":"Adressen sind"} aufgrund der aktuellen Kontaktregeln nicht auswählbar.</p>}
            <div className="min-w-0 rounded-lg border border-[var(--border)]">
              <div className="border-b border-[var(--border)] px-3 py-2 text-xs text-[var(--text-2)]" aria-live="polite">
                {visible.length ? `${currentPage*PAGE_SIZE+1}–${currentPage*PAGE_SIZE+visible.length} von ${filtered.length} Adressen` : "Keine passenden Adressen"}
              </div>
              <ul aria-label="Bekannte Empfänger" className="max-h-48 sm:max-h-64 overflow-y-auto divide-y divide-[var(--border)]">
                {visible.map(candidate=>{
                  const checked=selected.includes(candidate.email);
                  return <li key={candidate.email} className="min-w-0">
                    <label className="flex min-h-11 min-w-0 cursor-pointer items-start gap-3 px-3 py-2 hover:bg-[var(--surface-2)] focus-within:outline-2 focus-within:outline-offset-[-2px] focus-within:outline-[var(--sce-color-focus)]">
                      <SceCheckbox checked={checked} disabled={!checked&&selected.length>=maxRecipients}
                        onChange={()=>toggle(candidate.email)} className="mt-1" />
                      <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                        <span className="block text-sm font-medium">{candidate.email}</span>
                        <span className="block text-xs text-[var(--text-2)]">{candidate.labels.join(" · ")}</span>
                      </span>
                    </label>
                  </li>;
                })}
              </ul>
              {lastPage>0 && <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] p-2">
                <button type="button" className={action} disabled={currentPage===0} onClick={()=>setPage(currentPage-1)}>Zurück</button>
                <span className="text-xs text-[var(--text-2)]">{currentPage+1} / {lastPage+1}</span>
                <button type="button" className={action} disabled={currentPage===lastPage} onClick={()=>setPage(currentPage+1)}>Weiter</button>
              </div>}
            </div>
          </>}
          </div>
        </fieldset>
        {confirmDiscard && dirty && <div role="group" aria-label="Entwurf verwerfen bestätigen" className="min-w-0 space-y-2 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-3">
          <p className="text-sm">Ungespeicherten Entwurf und Empfängerauswahl verwerfen?</p>
          <div className="flex flex-wrap gap-2">
            <button ref={cancelDiscardButton} type="button" className={action} onClick={()=>{restoreDiscardFocus.current=true;setConfirmDiscard(false);}}>Weiter bearbeiten</button>
            <button type="button" className={action} disabled={!!busy} onClick={discardDraft}>Entwurf endgültig verwerfen</button>
          </div>
        </div>}
        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" className={action+" border-[var(--sce-primary)] font-semibold"} disabled={!canReview}>Nachricht prüfen</button>
          {dirty && !confirmDiscard && <button ref={discardTrigger} type="button" className={action} disabled={!!busy} onClick={()=>setConfirmDiscard(true)}>Entwurf verwerfen</button>}
          {busy && <span role="status" className="text-sm text-[var(--text-2)]">{busy==="load"?"Adressen werden geladen …":"Nachricht wird geprüft …"}</span>}
        </div>
        {review && <div role="region" aria-label="Geprüfte Nachricht" className="min-w-0 space-y-1 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-3">
          <div role="status">
            <p className="text-sm font-medium">Entwurf geprüft · nicht gesendet</p>
            <p className="text-xs text-[var(--text-2)]">{review.recipients.length} bestätigte {review.recipients.length===1?"Adresse":"Adressen"}:</p>
          </div>
          <ul className="space-y-1 text-sm [overflow-wrap:anywhere]">{review.recipients.map(email=><li key={email}>{email}</li>)}</ul>
          <div className="min-w-0 space-y-2 border-t border-[var(--border)] pt-2">
            <p className="font-medium text-sm [overflow-wrap:anywhere]">{review.subject}</p>
            <p className="whitespace-pre-wrap text-sm [overflow-wrap:anywhere]">{review.bodyText}</p>
          </div>
        </div>}
      </form>
    </div>
  </div>;
}
