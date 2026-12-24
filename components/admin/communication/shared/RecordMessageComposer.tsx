"use client";

import { createContext, useContext, type ReactNode, useEffect, useId, useMemo, useRef, useState, type FormEvent } from "react";
import { Plus, X, ChevronDown, Mail, LockKeyhole } from "lucide-react";
import { SceCheckbox } from "@/components/sce/forms/SceCheckbox";
import { MAX_EMAIL_BODY_LENGTH, MAX_EMAIL_SUBJECT_LENGTH } from "@/lib/communication/constants";

type Candidate = { email: string; labels: string[] };
type Failure = { ok: false; message: string; accessDenied?: boolean };
type Draft = { replyToMessageId?: string; selectedEmails: string[]; subject: string; bodyText: string };
type Review = {
  ok: true; recipients: string[]; subject: string; bodyText: string;
  // Local component composition only. A server review returns plain data.
  nextStep?: (edit: () => void, complete: () => void) => ReactNode;
};
type Props = {
  loadRecipients: (replyToMessageId?: string) => Promise<Failure | { ok: true; candidates: Candidate[]; excludedCount: number }>;
  reviewDraft: (draft: Draft) => Promise<Failure | Review>;
  maxRecipients: number;
  deliveryOptions?: { fields: ReactNode; dirty: boolean; reset: () => void };
  /** Compact record-scoped presentation. The same review and recipient rules apply. */
  recordContext?: { label: string; contactsHref: string; initiallyOpen?: boolean; signature?: string };
  children?: ReactNode;
};

// Both operations are read-only. Stop waiting on a lost response and
// never let a late result overwrite a newer selection or review.
async function boundedDraftRead<T extends Failure | { ok: true }>(
  reading: Promise<T>, closeAccess: (() => void) | null,
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("Draft check timed out")), 15_000);
  });
  try {
    // Only the UI wait expires. Keep an explicit authorization denial
    // authoritative for this record even after a later successful retry.
    const checked = reading.then(result => {
      if (!result.ok && result.accessDenied) closeAccess?.();
      return result;
    });
    return await Promise.race([checked, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

// A server-confirmed denial closes all record communication in this
// mounted profile, including old mailbox links and any local draft.
// Network failures and recipient validation errors must never close it.
export const RecordAccessContext = createContext<(() => void) | null>(null);

export function RecordAccessBoundary({children}: {children: ReactNode}) {
  const [closed, setClosed] = useState(false);
  const close = useMemo(() => () => setClosed(true), []);
  if (!closed) return <RecordAccessContext.Provider value={close}>{children}</RecordAccessContext.Provider>;
  return <div role="alert" className="space-y-2 text-sm text-[var(--foreground)] [overflow-wrap:anywhere]">
    <p>Der Zugriff auf die Kommunikation hat sich geändert. Der Verlauf und lokale Entwürfe wurden geschlossen.</p>
    <p className="text-xs text-[var(--text-2)]">Speichere andere Änderungen auf dieser Seite, bevor du sie neu lädst.</p>
    <button type="button" className={action} onClick={() => window.location.reload()}>Seite neu laden</button>
  </div>;
}

const PAGE_SIZE = 20;
const action = "inline-flex min-h-11 min-w-0 items-center justify-center rounded-lg border border-[var(--border)] px-3 py-2 text-sm font-medium text-[var(--foreground)] hover:bg-[var(--surface-2)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sce-primary)] disabled:opacity-50";
const field = "placeholder:text-[var(--text-2)] placeholder:opacity-100 w-full min-w-0 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--foreground)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sce-primary)]";

type ReplyHint = { messageId: string; address: string; subject: string | null };
const ReplyContext = createContext<null | { busy: boolean; start: (hint: ReplyHint) => void; compact?: boolean }>(null);

/** Only rendered for a native, received message inside an authorized composer.
 * A displayed sender is a hint, never an approved recipient. */
export function RecordReplyDraftButton({ messageId, address, subject }: ReplyHint) {
  const composer = useContext(ReplyContext);
  if (!composer) return null;
  return <button type="button" disabled={composer.busy}
    aria-label={"Antwort vorbereiten für "+address}
    className={action+" mt-1 max-w-full [overflow-wrap:anywhere]"+(composer.compact?" border-transparent text-[var(--sce-primary)]":"")}
    onClick={()=>composer.start({messageId,address,subject})}>{composer.compact ? "Antworten" : "Antwort vorbereiten"}</button>;
}

function replySubject(value: string | null) {
  const title = value?.trim().replace(/^(?:(?:re|aw):\s*)+/i,"").trim();
  // Do not carry control characters, clipped titles, or route placeholders
  // into a new outgoing subject. Text and attachments are never quoted.
  if (!title || title.length > MAX_EMAIL_SUBJECT_LENGTH-4 ||
      /[\p{Cc}\p{Cf}]|\[Antwortadresse\]/u.test(title)) return "";
  return "Re: "+title;
}

export function RecordMessageComposer({ loadRecipients, reviewDraft, maxRecipients, children, deliveryOptions, recordContext }: Props) {
  const closeAccess = useContext(RecordAccessContext);
  const id = useId();
  const [reply, setReply] = useState<ReplyHint | null>(null);
  const replyAddress = reply?.address;
  const [open, setOpen] = useState(Boolean(recordContext?.initiallyOpen));
  const [pickerOpen, setPickerOpen] = useState(false);
  const pickerTrigger = useRef<HTMLButtonElement>(null);
  const initialLoad = useRef(false);
  const [candidates, setCandidates] = useState<Candidate[] | null>(null);
  const [excludedCount, setExcludedCount] = useState(0);
  const [selected, setSelected] = useState<string[]>([]);
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const [subject, setSubject] = useState("");
  const [bodyText, setBodyText] = useState("");
  // The focused server render must not expose a clickable empty picker before
  // the initial authenticated client lookup has completed. The overview stays lazy.
  const [busy, setBusy] = useState<"load" | "review" | null>(recordContext?.initiallyOpen ? "load" : null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [review, setReview] = useState<Review | null>(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const discardTrigger = useRef<HTMLButtonElement>(null);
  const cancelDiscardButton = useRef<HTMLButtonElement>(null);
  const messageField = useRef<HTMLTextAreaElement>(null);
  // Never derive notification subjects from the message body or a private note.
  const defaultSubject = reply ? "Re: Nachricht vom Verein" : "Nachricht vom Verein";
  const searchField = useRef<HTMLInputElement>(null);
  const recipientList = useRef<HTMLUListElement>(null);
  const focusNextPage = useRef(false);
  const preview = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (review) preview.current?.focus();
  }, [review]);
  useEffect(() => {
    if (!focusNextPage.current) return;
    focusNextPage.current = false;
    const list = recipientList.current;
    if (list) list.scrollTop = 0;
    // At the recipient limit a whole page may be disabled.
    (list?.querySelector<HTMLInputElement>("input:enabled") ?? list)?.focus();
  }, [page]);
  const restoreDiscardFocus = useRef(false);
  useEffect(() => {
    if (confirmDiscard) cancelDiscardButton.current?.focus();
    else if (restoreDiscardFocus.current) {
      restoreDiscardFocus.current = false;
      discardTrigger.current?.focus();
    }
  }, [confirmDiscard]);
  const editor = useRef<HTMLDivElement>(null);
  const focusEditor = useRef(false);
  useEffect(()=>{
    if (open && focusEditor.current) {
      focusEditor.current=false;
      editor.current?.focus();
    }
  });
  const confirming = deliveryOptions && review?.nextStep;
  const dirty = Boolean(deliveryOptions?.dirty || replyAddress || subject || bodyText || selected.length);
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
  // Protect the in-memory draft when a record tab or contact link changes route.
  useEffect(() => {
    if (!dirty || !recordContext) return;
    function guard(event: MouseEvent) {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[href]") : null;
      if (!link || (link.target && link.target !== "_self")) return;
      const dest = new URL(link.href, window.location.href);
      if (dest.origin === window.location.origin && dest.pathname === window.location.pathname && dest.search === window.location.search) return;
      if (!window.confirm("Der Entwurf ist noch nicht gespeichert. Möchtest du diese Ansicht verlassen?")) {
        event.preventDefault(); event.stopPropagation();
      }
    }
    document.addEventListener("click", guard, true);
    return () => document.removeEventListener("click", guard, true);
  }, [dirty, recordContext]);
  // Synchronous lock prevents two fast activations before a React render.
  const inFlight = useRef(false);
  // Fetch the record-specific address book only for an explicitly opened view.
  // A collapsed overview must not perform an extra recipient request.
  useEffect(() => {
    if (!recordContext?.initiallyOpen || initialLoad.current) return;
    initialLoad.current = true;
    void reload(null, []);
    // The bound scope is remounted by its tenant/actor/record key.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recordContext?.initiallyOpen]);

  function startReply(hint: ReplyHint) {
    if (inFlight.current || confirming) return;
    focusEditor.current = true;
    setOpen(true);
    setConfirmDiscard(false);
    if (dirty) {
      editor.current?.focus();
      setError("Dein aktueller Entwurf bleibt erhalten. Verwirf ihn zuerst, um eine andere Antwort vorzubereiten.");
      return;
    }
    const address = hint.address.trim().toLowerCase();
    if (!address) return;
    setQuery("");
    setPage(0);
    setCandidates(null);
    const nextReply = { ...hint, address };
    setReply(nextReply);
    if (recordContext) setPickerOpen(true);
    setSubject(replySubject(hint.subject));
    void reload(nextReply);
  }

  // Direct replies remain bound to the verified original sender. Explicitly
  // switching to a new conversation removes the parent reference without
  // discarding the draft. The server then re-resolves only this record.
  function composeNewConversation() {
    if (inFlight.current || confirming) return;
    setOpen(true);
    focusEditor.current = true;
    if (replyAddress) {
      setQuery("");
      setReply(null);
      setSubject(value => value.replace(/^(?:(?:re|aw):\s*)+/i, ""));
      setPickerOpen(true);
      void reload(null, selected);
    } else if (candidates === null) void reload(null, []);
  }

  async function reload(target = reply, previousSelection = selected) {
    const onlyAddress = target?.address;
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy("load");
    setCandidates(null);
    setExcludedCount(0);
    setSelected([]);
    setNotice("");
    setReview(null);
    setError("");
    try {
      const result = await boundedDraftRead(loadRecipients(target?.messageId), closeAccess);
      if (!result.ok) {
        setSelected([]);
        setCandidates(null);
        setError(result.message);
        return;
      }
      const current = onlyAddress
        ? result.candidates.filter(candidate=>candidate.email===onlyAddress)
        : result.candidates;
      setCandidates(current);
      const eligible = new Set(current.map(candidate => candidate.email));
      const retained = previousSelection.filter(email => eligible.has(email));
      setSelected(retained);
      if (retained.length !== previousSelection.length) setNotice("Nicht mehr zulässige Adressen wurden aus der Auswahl entfernt.");
      if (onlyAddress && !current.length) {
        setNotice("Die Absenderadresse ist aktuell nicht auswählbar. Eine Antwort ist nicht möglich.");
      }
      setExcludedCount(onlyAddress ? 0 : result.excludedCount);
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
    if (inFlight.current || confirmDiscard || !candidates || !selected.length || !bodyText.trim()) return;
    inFlight.current = true;
    setBusy("review");
    if (recordContext) setPickerOpen(false);
    setReview(null);
    setError("");
    try {
      const signature=recordContext?.signature?.trim();
      const reviewedBody=signature && !bodyText.trimEnd().endsWith(signature)
        ? bodyText.trimEnd()+"\n\n"+signature : bodyText;
      const notificationSubject = subject.trim() || defaultSubject;
      const result = await boundedDraftRead(reviewDraft({
        selectedEmails: [...selected], subject: notificationSubject, bodyText:reviewedBody,
        ...(reply ? { replyToMessageId: reply.messageId } : {}),
      }), closeAccess);
      if (result.ok) {
        const expected = [...selected].sort();
        const actual = [...result.recipients].sort();
        if (actual.length !== expected.length || actual.some((email, index) => email !== expected[index])) {
          setCandidates(null);
          setSelected([]);
          setError("Empfängerauswahl konnte nicht bestätigt werden. Bitte Adressen neu laden.");
        } else if (result.subject !== notificationSubject || result.bodyText !== reviewedBody.replace(/\r\n/g,"\n").trim()) {
          setError("Die Vorschau stimmt nicht mit deinem Entwurf überein. Bitte erneut prüfen.");
        } else setReview(result);
      } else {
        setError(result.message);
        // Do not keep showing or reusing potentially revoked contacts.
        setCandidates(null);
        setSelected([]);
      }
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
    deliveryOptions?.reset();
    setPickerOpen(false);
    setSubject("");
    if (replyAddress) {
      setReply(null);
      setCandidates(null);
      void reload(null, []);
    }
    setBodyText("");
    setSelected([]);
    setQuery("");
    setPage(0);
    setReview(null);
    setNotice("");
    setError("");
    setConfirmDiscard(false);
    if (replyAddress) focusEditor.current = true;
    else messageField.current?.focus();
  }

  const search = query.trim().toLocaleLowerCase("de-CH");
  // Typing a message must not re-filter a long address book on each keypress.
  const filtered = useMemo(() => {
    if (!candidates || !search) return candidates ?? [];
    return candidates.filter(candidate =>
      [candidate.email, ...candidate.labels].some(value => value.toLocaleLowerCase("de-CH").includes(search)));
  }, [candidates, search]);
  const selectedRows = useMemo(() => {
    if (!selected.length || !candidates || (replyAddress && !recordContext)) return [];
    const byEmail = new Map(candidates.map(candidate => [candidate.email, candidate]));
    return selected.flatMap(email => {
      const row = byEmail.get(email);
      return row ? [row] : [];
    });
  }, [selected, candidates, replyAddress, recordContext]);
  const lastPage = Math.max(0, Math.ceil(filtered.length / PAGE_SIZE) - 1);
  const currentPage = Math.min(page, lastPage);
  const visible = filtered.slice(currentPage * PAGE_SIZE, (currentPage + 1) * PAGE_SIZE);
  const offPage = selected.length && selected.length - visible.filter(candidate => selected.includes(candidate.email)).length;
  function updateSearch(value: string) {
    if (recipientList.current) recipientList.current.scrollTop = 0;
    setQuery(value);
    setPage(0);
  }
  function changePage(next: number) {
    focusNextPage.current = true;
    setPage(next);
  }
  const canReview = Boolean(candidates && selected.length && bodyText.trim() && !busy && !confirmDiscard);

  const compact = Boolean(recordContext);
  const candidateName = (candidate: Candidate) => candidate.labels.find(label => !["Firmen-E-Mail","Rechnungs-E-Mail"].includes(label)) ?? candidate.labels[0] ?? candidate.email;
  const closePicker = () => { setPickerOpen(false); pickerTrigger.current?.focus(); };
  return <ReplyContext.Provider value={{busy:!!busy || !!confirming,start:startReply,compact}}>
    {compact && children}
    <div data-testid={compact ? "sponsor-record-composer" : undefined} className="min-w-0 rounded-xl border border-[var(--border)] bg-[var(--surface)]">
    <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 p-3">
      {compact ? <div className="flex min-w-0 flex-wrap items-center gap-2">
        <button type="button" className={action+" font-semibold"+(open?" border-[var(--sce-primary)]":"")} aria-expanded={open} aria-controls={id+"-composer"}
          onClick={()=> { if (open) { setOpen(false); setPickerOpen(false); } else { setOpen(true); if (candidates===null) void reload(); } }}>
          <Mail className="mr-1.5 size-4 shrink-0" aria-hidden />{open ? (replyAddress ? "Antwort verfassen" : "Neue Konversation") : replyAddress ? "Antwort weiter bearbeiten" : "Neue Konversation"}
        </button>
        {replyAddress && <button type="button" className={action+" border-transparent"} disabled={!!busy || !!confirming} onClick={composeNewConversation}>Neue Konversation</button>}
      </div> : <button type="button" className={action} aria-expanded={open} aria-controls={id+"-composer"}
        onClick={() => { setOpen(!open); setConfirmDiscard(false); if (!open && candidates === null) void reload(); }}>
        {open ? "Entwurf einklappen" : replyAddress ? "Antwort weiter bearbeiten" : "Nachricht verfassen"}
      </button>}
      {dirty && !confirming && <span className="text-xs text-[var(--text-2)]">Entwurf nicht gespeichert{!open && selected.length>0 ? " · "+selected.length+" ausgewählt" : ""}</span>}
    </div>
    <div ref={editor} tabIndex={-1} aria-label={replyAddress?"Antwortentwurf":"Nachrichtenentwurf"} role="group"
      id={id+"-composer"} hidden={!open} className="min-w-0 scroll-mt-24 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--sce-primary)] border-t border-[var(--border)] p-3 sm:p-4">
      {confirming ? confirming(
        () => { focusEditor.current = true; setReview(null); },
        () => { focusEditor.current = true; discardDraft(); },
      ) : <form className={"min-w-0 space-y-3"+(compact?"":" max-w-5xl space-y-4")} onSubmit={submit}>
        <p className={compact?"text-xs text-[var(--text-2)]":"text-sm text-[var(--text-2)]"}>{deliveryOptions
          ? "Externe Nachricht · Jede ausgewählte Adresse erhält eine eigene E-Mail. Prüfe die Nachricht vor dem Versand."
          : "Externe Nachricht · Nur Vorschau. Versand und Anhänge sind noch nicht freigegeben."}</p>
        {error && <p role="alert" className="min-w-0 text-sm font-medium text-[var(--foreground)] [overflow-wrap:anywhere]">{error}</p>}
        <fieldset disabled={busy==="review"} className={compact?"flex min-w-0 flex-col gap-3":"grid min-w-0 grid-cols-1 gap-4 items-start lg:grid-cols-2"}>
          <legend className="sr-only">Nachrichtenentwurf</legend>
          <div className={compact?"flex min-w-0 flex-col gap-3":"min-w-0 space-y-4"}>
          <div className={compact?"order-2 space-y-1":"space-y-1"}>
            <label htmlFor={id+"-body"} className="block text-sm font-medium">Nachricht</label>
            <textarea ref={messageField} id={id+"-body"} className={field+" min-h-28 resize-y"+(compact||replyAddress?"":" lg:min-h-72")} required placeholder={replyAddress ? "Antwort schreiben …" : "Nachricht schreiben …"} maxLength={MAX_EMAIL_BODY_LENGTH} value={bodyText}
              onChange={event=>{setBodyText(event.target.value);setReview(null);}} rows={4} />
          </div>
          <div className={compact?"order-1 space-y-1":"space-y-1"}>
            <label htmlFor={id+"-subject"} className="flex flex-wrap items-baseline justify-between gap-1 text-sm font-medium">
              Betreff <span aria-hidden="true" className="text-xs font-normal text-[var(--text-2)]">Optional</span>
            </label>
            <input id={id+"-subject"} className={field+" min-h-11"} aria-describedby={id+"-subject-hint"} placeholder={defaultSubject} maxLength={MAX_EMAIL_SUBJECT_LENGTH} value={subject}
              onChange={event=>{setSubject(event.target.value);setReview(null);}} />
            <p id={id+"-subject-hint"} className="sr-only">Optional · Ohne Eingabe gilt «{defaultSubject}».</p>
          </div>
          </div>
          {recordContext ? <fieldset disabled={busy==="load"} className="relative order-first min-w-0 space-y-2">
            <legend className="sr-only">Empfänger</legend>
            <div className="flex min-w-0 flex-wrap items-start gap-2 rounded-lg border border-[var(--border)] p-2">
              <span className="py-2 text-sm font-semibold">{replyAddress ? "Antwort an" : "An"}</span>
              <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
                {selectedRows.map(row => <span key={row.email} className="inline-flex min-w-0 max-w-full items-center gap-1 rounded-full bg-[var(--surface-2)] pl-3 text-sm font-medium" title={row.email}>
                  <span className="min-w-0 [overflow-wrap:anywhere]">{candidateName(row)}</span>
                  <button type="button" className="inline-flex size-10 shrink-0 items-center justify-center rounded-full hover:bg-[var(--border)] focus-visible:outline-2 focus-visible:outline-[var(--sce-primary)]" aria-label={row.email+" aus Auswahl entfernen"} onClick={()=>{toggle(row.email);pickerTrigger.current?.focus();}}><X className="size-4" aria-hidden /></button>
                </span>)}
                {selectedRows.length===0 && <span className="py-2 text-sm text-[var(--text-2)]">Empfänger auswählen</span>}
              </div>
              <button ref={pickerTrigger} type="button" className={action+" shrink-0 gap-1 text-[var(--sce-primary)]"} aria-expanded={pickerOpen} aria-controls={id+"-recipient-picker"}
                onClick={()=>{setPickerOpen(!pickerOpen); if(!pickerOpen&&candidates===null)void reload();}}>
                <Plus className="size-4" aria-hidden /> Empfänger <ChevronDown className="size-4" aria-hidden />
              </button>
            </div>
            {replyAddress && <p className="text-xs text-[var(--text-2)]">Direkte Antwort an die ursprüngliche Absenderadresse. Für weitere Kontakte eine neue Konversation wählen.</p>}
            {notice && <p role="status" className="text-sm text-[var(--text-2)]">{notice}</p>}
            {candidates?.length===0 && <div role="status" className="flex flex-wrap items-center gap-2 text-sm text-[var(--text-2)]">
              <span>{replyAddress?"Die Absenderadresse ist aktuell nicht auswählbar.":"Keine zulässigen E-Mail-Adressen bei diesem Sponsor."}</span>
              {!replyAddress && <a className={action+" text-[var(--sce-primary)]"} href={recordContext.contactsHref}>Kontakt hinzufügen</a>}
            </div>}
            {pickerOpen && <div id={id+"-recipient-picker"} data-testid="sponsor-record-recipient-picker" onKeyDown={event=>{if(event.key==="Escape"){event.preventDefault();closePicker();}}}
              className="min-w-0 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3 shadow-sm sm:ml-auto sm:max-w-md">
              <div className="mb-2 flex min-w-0 items-start justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="font-semibold [overflow-wrap:anywhere]">Kontakte von {recordContext.label}</h3>
                  <p className="flex items-center gap-1 text-xs text-[var(--text-2)]"><LockKeyhole className="size-3.5 shrink-0" aria-hidden />Nur diesem Sponsor zugeordnet</p>
                </div>
                <button type="button" className={action+" shrink-0"} onClick={closePicker}>Fertig</button>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-1">
                <span aria-live="polite" className="text-xs text-[var(--text-2)]">{selected.length} von max. {maxRecipients} ausgewählt</span>
                <button type="button" className={action+" text-xs"} onClick={()=>void reload()}>Adressen neu laden</button>
              </div>
              {candidates && candidates.length>0 && <>
                {!replyAddress && <input ref={searchField} id={id+"-search"} type="search" aria-label="Kontakte dieses Sponsors suchen" className={field+" mt-2 min-h-11"} value={query} onChange={event=>updateSearch(event.target.value)}
                  onKeyDown={event=>{if(event.key==="Enter"&&!event.nativeEvent.isComposing){event.preventDefault();recipientList.current?.querySelector<HTMLInputElement>("input:enabled")?.focus();}}} placeholder="Name oder E-Mail" />}
                <ul ref={recipientList} aria-label="Bekannte Empfänger" tabIndex={-1} className="mt-2 max-h-56 divide-y divide-[var(--border)] overflow-y-auto">
                  {visible.map(candidate=><li key={candidate.email} className="min-w-0">
                    <label className="flex min-h-11 min-w-0 cursor-pointer items-start gap-2 rounded-lg p-2 hover:bg-[var(--surface-2)] focus-within:outline-2 focus-within:outline-[var(--sce-primary)]">
                      <SceCheckbox checked={selected.includes(candidate.email)} disabled={!selected.includes(candidate.email)&&selected.length>=maxRecipients} onChange={()=>toggle(candidate.email)} className="mt-1" />
                      <span className="min-w-0 flex-1 [overflow-wrap:anywhere]"><span className="block text-sm font-semibold">{candidateName(candidate)}</span><span className="block text-xs text-[var(--text-2)]">{candidate.email}</span>
                      {candidate.labels.length>1&&<span className="block text-xs text-[var(--text-2)]">{candidate.labels.join(" · ")}</span>}</span>
                    </label>
                  </li>)}
                </ul>
                {!visible.length && <p role="status" className="py-2 text-sm text-[var(--text-2)]">Keine passenden Kontakte.</p>}
                {lastPage>0&&<div className="flex items-center justify-between gap-2 pt-2"><button type="button" className={action} disabled={currentPage===0} onClick={()=>changePage(currentPage-1)}>Zurück</button><span className="text-xs">{currentPage+1} / {lastPage+1}</span><button type="button" className={action} disabled={currentPage===lastPage} onClick={()=>changePage(currentPage+1)}>Weiter</button></div>}
              </>}
              {excludedCount>0&&<p className="mt-2 text-xs text-[var(--text-2)]">{excludedCount} {excludedCount===1?"Adresse ist":"Adressen sind"} aufgrund der Kontaktregeln nicht auswählbar.</p>}
              {candidates?.length===0&&<p className="text-sm text-[var(--text-2)]">Keine auswählbaren Kontakte.</p>}
            </div>}
          </fieldset> : <fieldset disabled={busy==="load"} className="min-w-0 space-y-3">
          <legend className="sr-only">Empfängerauswahl</legend>
          {!replyAddress && <h3 className="text-sm font-semibold text-[var(--foreground)]">Empfänger</h3>}
          <div className="flex flex-wrap items-center gap-2">
            {replyAddress
              ? <h3 className="min-w-0 flex-1 basis-28 text-sm font-semibold text-[var(--foreground)]">Antwort an</h3>
              : <span aria-live="polite" className="min-w-0 flex-1 basis-28 text-sm tabular-nums text-[var(--text-2)]">{selected.length} von max. {maxRecipients} ausgewählt</span>}
            {!replyAddress && !!selected.length && <button type="button" className={action} onClick={()=>{setSelected([]);setReview(null);setError("");setNotice("");searchField.current?.focus();}}>Auswahl leeren</button>}
            <button type="button" className={action} onClick={()=>void reload()}>Adressen neu laden</button>
          </div>
          {replyAddress && candidates?.length===1 && !selected.length && <p className="text-sm text-[var(--text-2)]">Bitte bestätige die Absenderadresse.</p>}
          {notice && <p role="status" className="text-sm text-[var(--text-2)]">{notice}</p>}
          {candidates && !replyAddress && selected.length>0 && <details className="min-w-0 rounded-lg border border-[var(--border)] px-3">
            <summary className="min-h-11 cursor-pointer py-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-[var(--sce-primary)]">Ausgewählte Adressen anzeigen</summary>
            <ul className="max-h-48 divide-y divide-[var(--border)] overflow-y-auto px-1" aria-label="Ausgewählte Adressen">
              {selectedRows.map(({email,labels})=><li key={email} className="flex min-w-0 flex-wrap items-center gap-2 py-1">
                <span className="min-w-0 flex-1 basis-36 text-sm [overflow-wrap:anywhere]">
                  {email}
                  <span className="block text-xs text-[var(--text-2)]">{labels.join(" · ")}</span>
                </span>
                <button type="button" className={action} aria-label={email+" aus Auswahl entfernen"} onClick={event=>{
                  // Move first, while the focused button is still in the DOM.
                  const row=event.currentTarget.parentElement;
                  const neighbor=row?.nextElementSibling ?? row?.previousElementSibling;
                  (neighbor?.querySelector("button") ?? searchField.current)?.focus();
                  toggle(email);
                }}>Entfernen</button>
              </li>)}
            </ul>
          </details>}
          {candidates?.length === 0 && !replyAddress && <p role="status" className="text-sm text-[var(--text-2)]">
            Keine auswählbaren Adressen. Bitte Firmen-E-Mail, Rechnungs-E-Mail oder aktive Kontakte prüfen.
          </p>}
          {candidates !== null && candidates.length > 0 && <>
            {!replyAddress && <><label htmlFor={id+"-search"} className="block text-sm font-medium">Adressen suchen</label>
            <input ref={searchField} id={id+"-search"} type="search" className={field+" min-h-11"} value={query} onChange={event=>updateSearch(event.target.value)}
              onKeyDown={event=>{
                if (event.key!=="Enter" || event.nativeEvent.isComposing) return;
                event.preventDefault();
                const list=recipientList.current;
                if (visible.length) (list?.querySelector<HTMLInputElement>("input:enabled") ?? list)?.focus();
              }} placeholder="Name oder E-Mail" /></>}
            {excludedCount>0 && <p className="text-xs text-[var(--text-2)]">{excludedCount} {excludedCount===1?"Adresse ist":"Adressen sind"} aufgrund der aktuellen Kontaktregeln nicht auswählbar.</p>}
            <div className="min-w-0 rounded-lg border border-[var(--border)]">
              {!replyAddress && <div className="flex flex-wrap items-center justify-between gap-1 border-b border-[var(--border)] px-3 py-2 text-xs text-[var(--text-2)]">
                <div aria-live="polite" aria-atomic="true" id={id+"-scope"}>
                  <span>{visible.length ? `${currentPage*PAGE_SIZE+1}–${currentPage*PAGE_SIZE+visible.length} von ${filtered.length} Adressen` : "Keine passenden Adressen"}</span>
                  {offPage>0 && <span className="block font-medium text-[var(--foreground)]">{offPage} ausserhalb dieser Seite ausgewählt</span>}
                </div>
                {query && <button type="button" className={action} onClick={() => {
                  updateSearch(""); searchField.current?.focus();
                }}>Suche löschen</button>}
              </div>}
              <ul ref={recipientList} aria-label="Bekannte Empfänger" tabIndex={-1}
                aria-describedby={replyAddress ? undefined : id+"-scope"}
                className="max-h-48 sm:max-h-64 overflow-y-auto divide-y divide-[var(--border)] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--sce-color-focus)]">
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
                <button type="button" className={action} disabled={currentPage===0} onClick={()=>changePage(currentPage-1)}>Zurück</button>
                <span className="text-xs text-[var(--text-2)]">{currentPage+1} / {lastPage+1}</span>
                <button type="button" className={action} disabled={currentPage===lastPage} onClick={()=>changePage(currentPage+1)}>Weiter</button>
              </div>}
            </div>
          </>}
          </fieldset>}
          {deliveryOptions?.fields}
        </fieldset>
        {confirmDiscard && dirty && <div role="group" aria-label="Entwurf verwerfen bestätigen" className="min-w-0 space-y-2 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-3">
          <p className="text-sm">Ungespeicherten Entwurf und Empfängerauswahl verwerfen?</p>
          <div className="flex flex-wrap gap-2">
            <button ref={cancelDiscardButton} type="button" className={action} onClick={()=>{restoreDiscardFocus.current=true;setConfirmDiscard(false);}}>Weiter bearbeiten</button>
            <button type="button" className={action} disabled={!!busy} onClick={discardDraft}>Entwurf endgültig verwerfen</button>
          </div>
        </div>}
        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" className={action+" border-[var(--sce-primary)] font-semibold"+(compact?" bg-[var(--sce-primary)] text-white! hover:bg-[var(--sce-primary)]/90":"")} disabled={!canReview}>Nachricht prüfen</button>
          {dirty && !confirmDiscard && <button ref={discardTrigger} type="button" className={action} disabled={!!busy} onClick={()=>setConfirmDiscard(true)}>Entwurf verwerfen</button>}
          {busy && <span role="status" className="text-sm text-[var(--text-2)]">{busy==="load"?"Adressen werden geladen …":"Nachricht wird geprüft …"}</span>}
        </div>
        {review && <div role="region" ref={preview} tabIndex={-1} aria-label="Geprüfte Nachricht" className="min-w-0 scroll-mt-24 space-y-1 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sce-color-focus)]">
          <div role="status">
            <p className="text-sm font-medium">Entwurf geprüft · nicht gesendet</p>
            <p className="text-xs text-[var(--text-2)]">{review.recipients.length} bestätigte {review.recipients.length===1?"Adresse":"Adressen"}:</p>
          </div>
          <button type="button" className={action} onClick={()=>messageField.current?.focus()}>Text bearbeiten</button>
          <ul className="space-y-1 text-sm [overflow-wrap:anywhere]">{review.recipients.map(email=><li key={email}>{email}</li>)}</ul>
          <div className="min-w-0 space-y-2 border-t border-[var(--border)] pt-2">
            <p className="font-medium text-sm [overflow-wrap:anywhere]">{review.subject}</p>
            <p className="whitespace-pre-wrap text-sm [overflow-wrap:anywhere]">{review.bodyText}</p>
          </div>
        </div>}
      </form>}
    </div>
  </div>
    {!compact && children}
  </ReplyContext.Provider>;
}
