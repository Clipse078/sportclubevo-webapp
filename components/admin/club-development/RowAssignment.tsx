"use client";

import { notifyPersonalTaskChange } from "@/lib/tasks/notify-personal-task-change";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import styles from "./RowAssignment.module.css";
import { useRouter } from "next/navigation";
import { Pencil } from "lucide-react";
import { PeoplePicker, type PersonPickerResult } from "@/components/shared/PeoplePicker";
import TaskPeopleMultiPicker from "@/components/admin/aufgaben/TaskPeopleMultiPicker";
import { assignAufgabeAction } from "@/app/(admin)/dashboard/aufgaben/actions";
import { loadRowAssignees } from "./assignment-actions";

export type Assignment = { kind: "Target" | "ClubStrategy" | "Task"; id: string; refresh?: () => void };

export function AssignmentHeader() {
  const [choices, setChoices] = useState<HTMLButtonElement[]>([]);
  return <><button type="button" className="hover:underline" onClick={event => {
    const section = event.currentTarget.closest("[data-backlog-owner], [data-detail]");
    const nodes = Array.from(section?.querySelectorAll<HTMLButtonElement>("[data-assign-title]") ?? [])
      .filter(node => node.closest("[data-backlog-owner]") === event.currentTarget.closest("[data-backlog-owner]"));
    if (!nodes.length) return;
    if (nodes.length === 1) nodes[0].click();
    else setChoices(nodes);
  }}>Verantwortlich</button>{choices.length > 0 && (
    <dialog ref={node => { if (node && !node.open) node.showModal(); }}
      className="m-auto max-h-[80dvh] w-[min(28rem,92vw)] rounded-xl bg-[var(--surface)] p-5 text-[var(--foreground)] shadow-xl backdrop:bg-black/30"
      aria-label="Ticket auswählen" onClick={e => e.stopPropagation()} onClose={() => setChoices([])}>
      <h2 className="mb-3 font-semibold">Verantwortlich · Ticket auswählen</h2>
      {choices.map((node,i) => <button key={i} type="button" className="block min-h-11 w-full border-b py-2 text-left hover:underline"
        onClick={event => { event.currentTarget.closest("dialog")?.close(); setChoices([]); if (node.isConnected && !node.disabled) node.click(); }}>{node.dataset.assignTitle}</button>)}
      <button type="button" className="mt-4" onClick={() => setChoices([])}>Abbrechen</button>
    </dialog>)}</>;
}

type RowAssignmentProps = {
  assignment: Assignment; title: string; owner?: string | null; children: ReactNode;
};

export function RowAssignment(props: RowAssignmentProps) {
  // Selection, version, and in-flight responses belong to one exact record.
  return <ScopedRowAssignment key={JSON.stringify([props.assignment.kind, props.assignment.id])} {...props} />;
}

function ScopedRowAssignment({ assignment, title, owner, children }: RowAssignmentProps) {
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" data-assign-title={title} aria-haspopup="dialog"
      aria-label={title + " · Verantwortlich: " + (owner || "Nicht zugewiesen") + " ändern"}
      className="group flex min-h-10 min-w-0 items-center gap-1 text-left hover:underline"
      onClick={() => setOpen(true)}>{children}<Pencil size={12} aria-hidden className="shrink-0 opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100"/></button>
    {open && <Editor assignment={assignment} title={title} owner={owner} close={() => setOpen(false)}/>}
  </>;
}

function Editor({ assignment, title, owner, close }: {
  assignment: Assignment; title: string; owner?: string | null; close: () => void;
}) {
  const { kind, id, refresh } = assignment;
  const router = useRouter();
  const ref = useRef<HTMLDialogElement>(null);
  const label = useId();
  const [known, setKnown] = useState<NonNullable<Awaited<ReturnType<typeof loadRowAssignees>>>>([]);
  const [ids, setIds] = useState<string[]>([]);
  const [person, setPerson] = useState<PersonPickerResult | null>(null);
  const [version, setVersion] = useState("");
  const [strategyRevision, setStrategyRevision] = useState<number | null>(null);
  const [currentOwner, setCurrentOwner] = useState(owner ?? null);
  const [hasOwner, setHasOwner] = useState(Boolean(owner));
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const active = useRef(false);
  const submitting = useRef(false);
  useEffect(() => {
    const dialog = ref.current!;
    const previous = document.activeElement;
    if (!dialog.open) dialog.showModal();
    active.current = true;
    const controller = new AbortController();
    async function load() {
      if (kind === "Task") {
        const people = await loadRowAssignees(id);
        if (!active.current || controller.signal.aborted) return;
        if (!people) throw new Error();
        setKnown(people);
        setIds(people.map(p => p.userId));
      } else if (kind === "Target") {
        const response = await fetch("/api/targets/" + encodeURIComponent(id), { cache: "no-store", redirect: "error", signal: controller.signal });
        if (!response.ok || response.redirected) throw new Error();
        const { target } = await response.json();
        if (!active.current || controller.signal.aborted) return;
        if (target?.id !== id || typeof target.updatedAt !== "string" || !Number.isFinite(Date.parse(target.updatedAt)) || target.status === "COMPLETED") throw new Error();
        setVersion(target.updatedAt);
        if (typeof target.responsiblePersonId === "string" || target.responsiblePersonId === null) {
          setHasOwner(Boolean(target.responsiblePersonId));
          if (typeof target.responsibleLabel === "string" || target.responsibleLabel === null) setCurrentOwner(target.responsibleLabel);
        }
      } else {
        const response = await fetch("/api/club-development/club-strategy?view=assignment&clubStrategyId=" + encodeURIComponent(id),
          { cache: "no-store", redirect: "error", signal: controller.signal });
        if (!response.ok || response.redirected) throw new Error();
        const { assignment: supplied } = await response.json();
        if (!active.current || controller.signal.aborted) return;
        if (supplied?.id !== id || !Number.isSafeInteger(supplied.contentRevision) || supplied.contentRevision < 0 ||
            (supplied.responsiblePersonId !== null && typeof supplied.responsiblePersonId !== "string") ||
            supplied.lifecycle === "Abgeschlossen") throw new Error();
        setStrategyRevision(supplied.contentRevision);
        setHasOwner(Boolean(supplied.responsiblePersonId));
        setCurrentOwner(typeof supplied.responsibleLabel === "string" ? supplied.responsibleLabel : null);
      }
      if (active.current && !controller.signal.aborted) setReady(true);
    }
    load().catch(() => { if (active.current && !controller.signal.aborted) setError("Zuweisung nicht verfügbar. Bitte Berechtigung prüfen."); });
    return () => {
      active.current = false;
      controller.abort();
      if (dialog.open) dialog.close();
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus({preventScroll:true});
    };
  }, [kind, id]);

  async function save(clear = false) {
    if (!ready || busy || submitting.current || !active.current) return;
    submitting.current = true;
    setBusy(true);
    setError("");
    try {
      if (kind === "Task") {
        const form = new FormData();
        form.set("taskId", id);
        form.set("assigneeUserIds", ids.join(","));
        const result = await assignAufgabeAction(form);
        if (!result.ok) throw new Error(result.message);
        notifyPersonalTaskChange();
        if (!active.current) return;
      } else {
        const goal = kind === "Target";
        const responsiblePersonId = clear ? null : person?.id;
        if (responsiblePersonId === undefined) throw new Error("Bitte eine Person auswählen.");
        const response = await fetch(goal ? "/api/targets/" + encodeURIComponent(id) : "/api/club-development/club-strategy", {
          method: "PATCH", redirect: "error", headers: { "Content-Type": "application/json" },
          body: JSON.stringify(goal ? { field: "summary", before: version, value: { responsiblePersonId } }
            : { clubStrategyId: id, field: "responsiblePersonId", before: strategyRevision, responsiblePersonId }),
        });
        const result = await response.json().catch(() => null);
        if (!active.current) return;
        if (!response.ok || response.redirected) {
          if (response.status === 409) {
            setReady(false);
            throw new Error("Der Eintrag wurde geändert. Bitte Dialog schliessen und erneut öffnen.");
          }
          throw new Error("Zuweisung fehlgeschlagen.");
        }
        // Goal summary acknowledges success; strategy owner patch additionally
        // confirms the exact record and owner.
        if (goal ? result?.ok !== true : (result?.id !== id || result?.responsiblePersonId !== responsiblePersonId)) throw new Error("Zuweisung nicht bestätigt. Bitte neu laden.");
      }
      if (!active.current) return;
      if (refresh) refresh(); else router.refresh();
      close();
    } catch (cause) {
      if (!active.current) return;
      setError(cause instanceof Error ? cause.message : "Speichern fehlgeschlagen.");
      setBusy(false);
    } finally {
      submitting.current = false;
    }
  }

  return <dialog ref={ref} aria-labelledby={label} onCancel={e => { e.preventDefault(); if (!busy) close(); }}
    className={styles.editor}>
    <div className={styles.content}>
    <h2 id={label} className="text-lg font-semibold">Verantwortlich</h2>
    <p className="mb-4 text-sm [overflow-wrap:anywhere]">{title}</p>
    {!ready && !error && <p role="status">Wird geladen …</p>}
    {ready && <fieldset disabled={busy} className="min-w-0 space-y-3">
      {kind === "Task" ? <TaskPeopleMultiPicker label="Verantwortlich" hideLabel omitHiddenField
        fieldName="assigneeUserIds" selectedIds={ids} initialKnown={known} onSelectedIdsChange={setIds} disabled={busy}/> :
        <>
          <p className="text-sm">Aktuell · {currentOwner || (hasOwner ? "Zugewiesen" : "Nicht zugewiesen")}</p>
          <PeoplePicker selected={person} onSelect={setPerson} onClearSelected={() => setPerson(null)}/>
        </>}
    </fieldset>}
    {error && <p role="alert" className="mt-2 text-sm">{error}</p>}
    </div>
    {/* Keep the list from collapsing and shifting footer buttons before click. */}
    <div onMouseDown={event => {
      if (event.target instanceof Element && event.target.closest("button")) {
        event.preventDefault(); event.stopPropagation();
      }
    }} className="flex flex-wrap items-center justify-end gap-3 border-t border-[var(--border)] px-4 py-2 text-sm">
      {ready && kind !== "Task" && hasOwner && <button type="button" className="mr-auto min-h-11 underline" disabled={busy} onClick={() => save(true)}>Zuweisung entfernen</button>}
      <button type="button" className="min-h-11" disabled={busy} onClick={close}>Abbrechen</button>
      <button type="button" className="min-h-11 rounded-lg bg-[var(--sce-primary)] px-4 font-semibold text-white disabled:opacity-50"
        disabled={!ready || busy || (kind !== "Task" && !person)} onClick={() => save()}>{busy ? "Speichern …" : "Speichern"}</button>
    </div>
  </dialog>;
}
