"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { Loader2, ArrowDownToLine, RefreshCw } from "lucide-react";
import { SceExpandablePanel } from "@/components/sce/page/SceExpandablePanel";
import { SwitchThumb } from "@/components/ui/SwitchToggle";
import type { CarryForwardEligibleItem, CarryForwardSourceType } from "@/lib/meetings/meeting-carry-forward";
import {
  workspaceGhostButtonClass,
  workspacePrimaryButtonClass,
} from "./meetingWorkspaceFieldClasses";

type Props = {
  meetingId: string;
  canManage: boolean;
  onApplied: () => void;
};

function formatMeetingDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("de-CH", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "UTC",
  }).format(d);
}

export function MeetingCarryForwardPanel(props: Props) {
  if (!props.canManage) return null;
  return <CarryForwardSession key={props.meetingId} {...props} />;
}

function CarryForwardSession({ meetingId, onApplied }: Props) {
  const [items, setItems] = useState<CarryForwardEligibleItem[]>([]);
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [error, setError] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [pending, startTransition] = useTransition();
  const mounted = useRef(false);
  const loadRequest = useRef<AbortController | null>(null);
  const applying = useRef(false);

  const load = useCallback(async () => {
    loadRequest.current?.abort();
    const request = new AbortController();
    loadRequest.current = request;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/meetings/${encodeURIComponent(meetingId)}/carry-forward`, { cache: "no-store", redirect: "error", signal: request.signal });
      const data = await res.json();
      if (!mounted.current || request.signal.aborted) return;
      if (!res.ok || res.redirected || !Array.isArray(data.items)) throw new Error(data?.error ?? "Laden fehlgeschlagen.");
      setItems(data.items);
      setSelected(new Set());
    } catch (e) {
      if (!mounted.current || request.signal.aborted) return;
      setError(e instanceof Error ? e.message : "Fehler");
      setItems([]);
      setSelected(new Set());
    } finally {
      if (mounted.current && !request.signal.aborted) setLoading(false);
    }
  }, [meetingId]);

  useEffect(() => {
    mounted.current = true;
    void load();
    return () => { mounted.current = false; loadRequest.current?.abort(); };
  }, [load]);

  function toggle(item: CarryForwardEligibleItem) {
    if (item.sourceType === "ACTION_OPEN") return;
    const key = item.key;
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  function applySelected() {
    const picks = items.filter(
      (i) => selected.has(i.key) && i.sourceType !== "ACTION_OPEN",
    );
    if (picks.length === 0 || loading || applying.current) return;
    applying.current = true;
    setError(null);
    setOutcome(null);
    startTransition(async () => {
      try {
        const selections = picks.map((p) => ({
          sourceType: p.sourceType as CarryForwardSourceType,
          sourceAgendaItemId: p.sourceAgendaItemId,
          sourceTaskId: p.sourceTaskId,
          sourceActionId: p.sourceActionId,
        }));
        const res = await fetch(`/api/meetings/${encodeURIComponent(meetingId)}/carry-forward`, {
          method: "POST",
          redirect: "error",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ selections }),
        });
        const data = await res.json();
        if (!mounted.current) return;
        if (!res.ok || res.redirected || ![data?.agendaCreated, data?.tasksLinked, data?.skipped].every(n => Number.isSafeInteger(n) && n >= 0)) {
          throw new Error(data?.error ?? "Übernahme nicht bestätigt. Bitte aktualisieren.");
        }
        await load();
        if (mounted.current) {
          setOutcome(`${data.agendaCreated} Traktanden übernommen · ${data.tasksLinked} Aufgaben verknüpft · ${data.skipped} übersprungen`);
          onApplied();
        }
      } catch (e) {
        if (mounted.current) setError(e instanceof Error ? e.message : "Fehler");
      } finally {
        applying.current = false;
      }
    });
  }

  const selectableCount = items.filter(item => item.sourceType !== "ACTION_OPEN").length;

  return (
    <SceExpandablePanel
      defaultOpen={false}
      summary={
        <span className="flex items-center gap-2 text-sm font-semibold text-[var(--foreground)]">
          Offene Themen übernehmen
          {!loading && selectableCount > 0 && <span className="rounded-full bg-[var(--surface-2)] px-2 py-1 text-xs font-medium text-[var(--text-2)]">{selectableCount}</span>}
        </span>
      }
    >
      <div className="space-y-3" data-testid="meeting-carry-forward-panel">
        {outcome && <p role="status" className="text-sm text-[var(--text-2)]">{outcome}</p>}
        {error ? (
          <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800" role="alert">
            {error}
          </p>
        ) : null}
        {loading ? (
          <p className="flex items-center gap-2 text-sm text-[var(--text-2)]">
            <Loader2 className="h-4 w-4 animate-spin" /> Laden…
          </p>
        ) : items.length === 0 ? (
          <p className="text-sm text-[var(--text-2)]">Keine übernehmbaren offenen Punkte gefunden.</p>
        ) : (
          <ul className="max-h-72 space-y-2 overflow-y-auto">
            {items.map((item) => (
              <li
                key={item.key}
                className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2"
              >
                <div className="flex items-start gap-3">
                  <SwitchThumb
                    id={`carry-fwd-${item.key}`}
                    checked={selected.has(item.key)}
                    onChange={() => toggle(item)}
                    disabled={loading || pending || item.sourceType === "ACTION_OPEN"}
                    aria-label={`${item.title} zur Übernahme auswählen`}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium text-[var(--foreground)]">{item.title}</span>
                    <span className="mt-0.5 block text-xs text-[var(--text-2)]">
                      {item.sourceMeetingTitle} · {formatMeetingDate(item.sourceMeetingDate)} · {item.statusLabel}
                      {item.sourceType === "TASK_OPEN"
                        ? " · Aufgabe"
                        : item.sourceType === "ACTION_OPEN"
                          ? " · Massnahme (nur Anzeige)"
                          : " · Traktandum"}
                    </span>
                    {item.ownerLabel ? (
                      <span className="block text-xs text-[var(--muted)]">Verantwortlich: {item.ownerLabel}</span>
                    ) : null}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        )}
        <div className="flex flex-wrap items-center gap-2 border-t border-[var(--border)] pt-3">
          <button
            type="button"
            className={workspacePrimaryButtonClass}
            disabled={loading || pending || selected.size === 0}
            onClick={applySelected}
          >
            {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowDownToLine size={16} aria-hidden/>}
            <span>{selected.size ? selected.size + " übernehmen" : "Übernehmen"}</span>
          </button>
          <button type="button" className={workspaceGhostButtonClass} disabled={loading || pending} onClick={() => void load()}>
            <RefreshCw size={15} aria-hidden data-icon-tone="inherit" className="mr-1"/> Aktualisieren
          </button>
        </div>
        {items.length > 0 && <p className="text-xs leading-relaxed text-[var(--text-2)]">
          Wählen Sie die offenen Traktanden oder Aufgaben aus. Aufgaben werden verknüpft, nicht dupliziert; Beschlüsse und Massnahmen werden nicht automatisch übernommen.
        </p>}
      </div>
    </SceExpandablePanel>
  );
}
