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
        onClick={event => { event.currentTarget.closest("dialog")?.close(); setChoices([]); node.click(); }}>{node.dataset.assignTitle}</button>)}
      <button type="button" className="mt-4" onClick={() => setChoices([])}>Abbrechen</button>
    </dialog>)}</>;
}

export function RowAssignment({ assignment, title, owner, children }: {
  assignment: Assignment; title: string; owner?: string | null; children: ReactNode;
}) {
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
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    const dialog = ref.current!;
    const previous = document.activeElement;
    if (!dialog.open) dialog.showModal();
    let active = true;
    async function load() {
      if (kind === "Task") {
        const people = await loadRowAssignees(id);
        if (!active) return;
        if (!people) throw new Error();
        setKnown(people);
        setIds(people.map(p => p.userId));
      } else if (kind === "Target") {
        const response = await fetch("/api/targets/" + encodeURIComponent(id), { cache: "no-store" });
        if (!response.ok) throw new Error();
        const { target } = await response.json();
        if (!active) return;
        setVersion(target.updatedAt);
      }
      if (active) setReady(true);
    }
    load().catch(() => { if (active) setError("Zuweisung nicht verfügbar. Bitte Berechtigung prüfen."); });
    return () => {
      active = false;
      if (dialog.open) dialog.close();
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus({preventScroll:true});
    };
  }, [kind, id]);

  async function save(clear = false) {
    if (!ready || busy) return;
    setBusy(true);
    try {
      if (kind === "Task") {
        const form = new FormData();
        form.set("taskId", id);
        form.set("assigneeUserIds", ids.join(","));
        const result = await assignAufgabeAction(form);
        if (!result.ok) throw new Error(result.message);
        notifyPersonalTaskChange();
      } else {
        const goal = kind === "Target";
        const responsiblePersonId = clear ? null : person?.id;
        if (responsiblePersonId === undefined) throw new Error("Bitte eine Person auswählen.");
        const response = await fetch(goal ? "/api/targets/" + encodeURIComponent(id) : "/api/club-development/club-strategy", {
          method: goal ? "PATCH" : "PUT", headers: { "Content-Type": "application/json" },
          body: JSON.stringify(goal ? { field: "summary", before: version, value: { responsiblePersonId } }
            : { clubStrategyId: id, responsiblePersonId }),
        });
        if (!response.ok) throw new Error(response.status === 409 ? "Das Ziel wurde geändert. Bitte neu laden." : "Zuweisung fehlgeschlagen.");
      }
      if (refresh) refresh(); else router.refresh();
      close();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Speichern fehlgeschlagen.");
      setBusy(false);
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
          <p className="text-sm">Aktuell · {owner || "Nicht zugewiesen"}</p>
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
      {ready && kind !== "Task" && owner && <button type="button" className="mr-auto min-h-11 underline" disabled={busy} onClick={() => save(true)}>Zuweisung entfernen</button>}
      <button type="button" className="min-h-11" disabled={busy} onClick={close}>Abbrechen</button>
      <button type="button" className="min-h-11 rounded-lg bg-[var(--sce-primary)] px-4 font-semibold text-white disabled:opacity-50"
        disabled={!ready || busy || (kind !== "Task" && !person)} onClick={() => save()}>{busy ? "Speichern …" : "Speichern"}</button>
    </div>
  </dialog>;
}
