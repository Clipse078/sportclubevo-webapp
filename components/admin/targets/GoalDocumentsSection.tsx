"use client";

import SceClubDevelopmentContextualCreateCollapsibleShell from "@/components/sce/club-development/SceClubDevelopmentContextualCreateCollapsibleShell";
import { Download, Paperclip, X } from "lucide-react";
import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from "react";

type DocumentItem = { id: string; title: string; version: number };
type DocumentResults = { items: DocumentItem[]; more: boolean };

const secondaryAction = "fca-button-secondary min-h-11 w-fit";
const primaryAction = "fca-button-primary min-h-11 w-fit";
const pageSize = 20;

class ReadOnlyGoal extends Error {}

async function loadResults(url: string, signal: AbortSignal): Promise<DocumentResults> {
  const response = await fetch(url, { cache: "no-store", signal });
  if (response.status === 409) throw new ReadOnlyGoal();
  if (!response.ok) throw new Error("Unavailable");
  return response.json();
}

function DocumentPicker({ endpoint, onLinked, onLocked }: {
  endpoint: string;
  onLinked: () => void;
  onLocked: () => void;
}) {
  const fieldId = useId();
  const searchRequest = useRef<AbortController | null>(null);
  const saving = useRef(false);
  const [query, setQuery] = useState("");
  const [result, setResult] = useState<DocumentResults | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [phase, setPhase] = useState<"idle" | "searching" | "saving">("idle");
  const [error, setError] = useState("");

  useEffect(() => () => searchRequest.current?.abort(), []);

  async function search(event: FormEvent) {
    event.preventDefault();
    const term = query.trim();
    if (term.length < 2 || saving.current) return;
    searchRequest.current?.abort();
    const request = new AbortController();
    searchRequest.current = request;
    setPhase("searching");
    setResult(null);
    setSelected(null);
    setError("");
    try {
      const matches = await loadResults(endpoint + "?" + new URLSearchParams({ q: term }), request.signal);
      if (!request.signal.aborted) setResult(matches);
    } catch (error) {
      if (request.signal.aborted) return;
      if (error instanceof ReadOnlyGoal) onLocked();
      else setError("Suche fehlgeschlagen. Bitte erneut versuchen.");
    } finally {
      if (!request.signal.aborted) setPhase("idle");
    }
  }

  async function link() {
    if (!selected || phase !== "idle" || saving.current) return;
    saving.current = true;
    setPhase("saving");
    setError("");
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ versionId: selected }),
      });
      if (response.status === 409) return onLocked();
      if (!response.ok) throw new Error("Unavailable");
      setSelected(null);
      onLinked();
    } catch {
      setError("Die Verknüpfung konnte nicht gespeichert werden. Prüfe die Auswahl oder versuche es erneut.");
    } finally {
      saving.current = false;
      setPhase("idle");
    }
  }

  return (
    <div className="grid min-w-0 gap-3 border-b border-[var(--border)] pb-4">
      <form onSubmit={search} className="grid min-w-0 gap-2">
        <label htmlFor={fieldId} className="text-sm font-semibold">Vorhandene Dokumente suchen</label>
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <input id={fieldId} type="search" required minLength={2} maxLength={100}
            className="fca-input min-h-11 min-w-0 flex-[1_1_15rem]" disabled={phase === "saving"}
            value={query} onChange={event => {
              searchRequest.current?.abort();
              setQuery(event.target.value);
              setResult(null);
              setSelected(null);
              setError("");
              setPhase("idle");
            }} />
          <button type="submit" className={secondaryAction} disabled={query.trim().length < 2 || phase !== "idle"}>
            Suchen
          </button>
        </div>
      </form>
      {phase === "searching" && <p role="status" className="text-sm">Suche läuft …</p>}
      {error && <p role="alert" className="text-sm">{error}</p>}
      {result && (result.items.length === 0
        ? <p role="status" className="text-sm text-[var(--text-2)]">Keine freigegebene Version gefunden.</p>
        : <fieldset className="grid min-w-0 gap-1" disabled={phase === "saving"}>
          <legend className="mb-2 text-sm font-medium">Version auswählen</legend>
          {result.items.map(item => (
            <label key={item.id} className="flex min-h-11 min-w-0 items-center gap-3 rounded-lg border border-[var(--border)] px-3 py-2">
              <input type="radio" className="size-4 shrink-0" name={fieldId} value={item.id}
                checked={selected === item.id} onChange={() => { setSelected(item.id); setError(""); }} />
              <span className="min-w-0 text-sm [overflow-wrap:anywhere]">{item.title} · Version {item.version}</span>
            </label>
          ))}
          {result.more && <p className="text-sm text-[var(--text-2)]">Verfeinere die Suche für weitere Ergebnisse.</p>}
        </fieldset>)}
      {result && result.items.length > 0 && <button type="button" className={primaryAction}
        disabled={!selected || phase !== "idle"} onClick={link}>
        {phase === "saving" ? "Wird verknüpft …" : "Version verknüpfen"}
      </button>}
    </div>
  );
}

type GoalDocumentProps = { targetId: string; canManage: boolean };

export default function GoalDocumentsSection(props: GoalDocumentProps) {
  // Never reuse protected rows or pending picker state after a scope change.
  return <GoalDocumentPanel key={JSON.stringify([props.targetId, props.canManage])} {...props} />;
}

function GoalDocumentPanel({ targetId, canManage }: GoalDocumentProps) {
  const [outcome, setOutcome] = useState<"idle" | "linked" | "unlinked" | "locked">("idle");
  const mounted = useRef(false);
  const endpoint = "/api/targets/" + encodeURIComponent(targetId) + "/documents";
  const panelId = useId();
  const requestRef = useRef<AbortController | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [list, setList] = useState<DocumentResults | null>(null);
  const [offset, setOffset] = useState(0);
  const [status, setStatus] = useState<"idle" | "loading" | "failed">("loading");
  const [unlinking, setUnlinking] = useState<string | null>(null);
  const pendingUnlink = useRef(false);
  const [unlinkError, setUnlinkError] = useState("");

  const load = useCallback((nextOffset = 0) => {
    requestRef.current?.abort();
    const request = new AbortController();
    requestRef.current = request;
    void loadResults(endpoint + "?offset=" + nextOffset, request.signal).then(result => {
      if (request.signal.aborted) return;
      setList(current => {
        if (!nextOffset || !current) return result;
        const existing = new Set(current.items.map(row => row.id));
        return { ...result, items: [...current.items, ...result.items.filter(row => !existing.has(row.id))] };
      });
      setOffset(nextOffset);
      setStatus("idle");
    }).catch(() => {
      if (request.signal.aborted) return;
      setList(null);
      setStatus("failed");
    });
  }, [endpoint]);

  function reload(nextOffset = 0) {
    setStatus("loading");
    if (!nextOffset) setList(null);
    load(nextOffset);
  }

  async function unlink(referenceId: string) {
    if (!canManage || outcome === "locked" || pendingUnlink.current) return;
    pendingUnlink.current = true;
    setUnlinking(referenceId);setUnlinkError("");setOutcome("idle");
    try {
      const response = await fetch(endpoint + "?" + new URLSearchParams({ reference: referenceId }), { method: "DELETE" });
      if (!mounted.current) return;
      if (response.status === 409) { setExpanded(false);setOutcome("locked");return; }
      if (!response.ok) throw new Error("Unavailable");
      setOutcome("unlinked");reload();
    } catch {
      if (mounted.current) setUnlinkError("Verknüpfung konnte nicht entfernt werden. Bitte erneut versuchen.");
    } finally {
      pendingUnlink.current = false;
      if (mounted.current) setUnlinking(null);
    }
  }

  useEffect(() => {
    mounted.current = true;
    load();
    return () => {
      mounted.current = false;
      requestRef.current?.abort();
    };
  }, [load]);

  return <div data-testid="goal-documents" className="mt-4 grid min-w-0 gap-2 border-t border-[var(--border)] pt-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h4 className="flex items-center gap-2 text-sm font-semibold"><Paperclip size={16} aria-hidden/> Dokumente {list && <span className="font-normal">{list.items.length}{list.more ? "+" : ""}</span>}</h4>
      {canManage && outcome !== "locked" && <button type="button" aria-expanded={expanded} aria-controls={panelId}
        className="min-h-11 text-sm text-[var(--sce-primary)] hover:underline"
        data-testid="goal-documents-toggle" onClick={() => { setOutcome("idle"); setExpanded(value => !value); }}>
        {expanded ? "Schliessen" : "+ Dokument verknüpfen"}
      </button>}
    </div>
    <SceClubDevelopmentContextualCreateCollapsibleShell
      actionLabel="Dokument verknüpfen" hideToggle expanded={expanded}
      onExpandedChange={setExpanded} panelDomId={panelId}
      cardTestId="goal-document-picker" collapseToggleTestId="goal-document-picker-toggle">
      {expanded && canManage && <DocumentPicker endpoint={endpoint}
        onLocked={() => { setExpanded(false); setOutcome("locked"); }}
        onLinked={() => {
          if (!mounted.current) return;
          setExpanded(false);
          setOutcome("linked");
          reload();
        }} />}
    </SceClubDevelopmentContextualCreateCollapsibleShell>
      {outcome === "linked" && <p role="status" className="text-sm">Dokument verknüpft.</p>}
      {outcome === "unlinked" && <p role="status" className="text-sm">Verknüpfung entfernt.</p>}
      {unlinkError && <p role="alert" className="text-sm">{unlinkError}</p>}
      {outcome === "locked" && <p role="alert" className="text-sm">Ziel oder Strategie ist abgeschlossen. Dokumente sind schreibgeschützt.</p>}
      {status === "loading" && <p role="status" className="text-sm">Dokumente werden geladen …</p>}
      {status === "failed" && <div className="grid gap-2">
        <p role="alert" className="text-sm">Dokumente konnten nicht geladen werden.</p>
        <button type="button" className={secondaryAction} onClick={() => reload()}>Erneut laden</button>
      </div>}
      {list && (list.items.length === 0
        ? <p className="text-sm text-[var(--text-2)]">Keine freigegebenen Dokumente verknüpft.</p>
        : <ul className="divide-y divide-[var(--border)]">
          {list.items.map(item => (
            <li key={item.id} className="flex min-w-0 items-center gap-2">
              <a className="flex min-h-11 min-w-0 flex-1 items-center gap-2 py-2 text-sm font-medium text-[var(--sce-primary)] underline-offset-2 hover:underline focus-visible:outline-2"
                href={endpoint + "?" + new URLSearchParams({ reference: item.id })}
                aria-label={item.title + " · Version " + item.version + " herunterladen"}>
                <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{item.title}</span>
                <span className="shrink-0 text-xs text-[var(--text-2)]">Version {item.version}</span>
                <Download size={16} aria-hidden="true" className="shrink-0" />
              </a>
              {canManage && outcome !== "locked" && <button type="button" className="inline-flex size-11 shrink-0 items-center justify-center rounded-md text-[var(--text-2)] hover:bg-[var(--surface-2)] focus-visible:outline-2" aria-label={"Verknüpfung entfernen: " + item.title} title="Nur Verknüpfung entfernen" disabled={unlinking !== null} onClick={() => void unlink(item.id)}><X size={16} aria-hidden="true" /></button>}
            </li>
          ))}
        </ul>)}
      {list?.more && <button type="button" className={secondaryAction} disabled={status === "loading"}
        onClick={() => reload(offset + pageSize)}>Weitere Dokumente</button>}
  </div>;
}
