"use client";

import { useRef, useState } from "react";
import dynamic from "next/dynamic";
import TaskDescriptionContent from "@/components/admin/aufgaben/TaskDescriptionContent";
import { storedTaskDescriptionIsEmpty } from "@/lib/tasks/task-description";
import { useRouter } from "next/navigation";
import { Pencil } from "lucide-react";
import { EditableRecordHeading } from "@/components/sce/workspace/EditableRecordHeading";
import type { TargetStatus } from "@prisma/client";
import { formatTargetStatusLabel, TARGET_STATUS_LABELS } from "@/lib/targets/target-presentation";
import { clubDevelopmentFetchJson } from "@/lib/club-development/client-fetch";
import { sceStatusTone } from "@/lib/design-system/status-tone";
import s from "./DevelopmentTree.module.css";

const GoalDescriptionEditor = dynamic(
  () => import("@/components/admin/aufgaben/TaskDescriptionFormField"),
  { ssr: false, loading: () => <p role="status">Beschreibung wird geladen …</p> },
);

type Field = "status" | "title" | "description";

async function saveField(id: string, field: Field, before: string | null, value: string | null) {
  const response = await fetch("/api/targets/" + encodeURIComponent(id), {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ field, before, value }),
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || "Nicht gespeichert. Bitte erneut versuchen.");
  const saved = body?.target?.[field];
  if (typeof saved !== "string" && !(field === "description" && saved === null)) {
    throw new Error("Speicherbestätigung fehlt. Bitte neu laden.");
  }
  return saved as string | null;
}

export function GoalHeading({ id, title }: { id: string; title: string }) {
  return (
    <EditableRecordHeading title={title} label="Zieltitel" maxLength={180} onSave={async (before, next) => {
      const saved = await saveField(id, "title", before, next);
      if (saved === null) throw new Error("Speicherbestätigung fehlt. Bitte neu laden.");
      return saved;
    }} />
  );
}

export function StrategyHeading({ id, title, storedTitle }: {
  id: string; title: string; storedTitle: string | null;
}) {
  return (
    <EditableRecordHeading title={title} storedTitle={storedTitle} label="Strategietitel" maxLength={180}
      onSave={async (before, next) => {
        const result = await clubDevelopmentFetchJson<{ title: string }>("/api/club-development/club-strategy", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ clubStrategyId: id, before, title: next }),
        });
        if (!result.ok) throw new Error(result.message);
        if (typeof result.data?.title !== "string") throw new Error("Speicherbestätigung fehlt. Bitte neu laden.");
        return result.data.title;
      }}
    />
  );
}

type GoalStatusProps = { id: string; title: string; status: string; editable: boolean };

export function GoalStatus(props: GoalStatusProps) {
  return <GoalStatusControl key={JSON.stringify([props.id, props.status, props.editable])} {...props} />;
}

function GoalStatusControl({ id, title, status, editable }: GoalStatusProps) {
  const router = useRouter();
  const [current, setCurrent] = useState(status);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const locked = useRef(false);
  const label = formatTargetStatusLabel(current);
  if (!editable || !(current in TARGET_STATUS_LABELS)) {
    return <span className={s.status} data-sce-status-tone={sceStatusTone(label)}>{label}</span>;
  }
  return <div className={s.statusField}>
    <select className={s.status} data-sce-status-tone={sceStatusTone(label)} aria-label={"Status · " + title}
      value={current} disabled={busy} aria-busy={busy} onChange={async event => {
        if (locked.current) return;
        const select = event.currentTarget;
        locked.current = true; setBusy(true); setError("");
        try {
          const next = await saveField(id, "status", current, event.target.value);
          if (!select.isConnected) return;
          if (!next) throw new Error("Status konnte nicht gespeichert werden.");
          setCurrent(next); router.refresh();
        } catch (err) {
          setError(err instanceof Error ? err.message : "Status konnte nicht gespeichert werden.");
        } finally { locked.current = false; setBusy(false); }
      }}>
      {(Object.keys(TARGET_STATUS_LABELS) as TargetStatus[]).map(key =>
        <option value={key} key={key}>{TARGET_STATUS_LABELS[key]}</option>)}
    </select>
    {error && <span role="alert" className={s.inlineError}>{error}</span>}
  </div>;
}

type GoalFieldProps = {
  id: string; field: "title" | "description"; value: string | null; editable: boolean;
};

export function GoalTextField(props: GoalFieldProps) {
  // Drop the editor, pending selection and save baseline on a scope change.
  // A same-goal refresh must preserve a draft for conflict handling.
  return <ScopedGoalField key={JSON.stringify([props.id, props.field, props.editable])} {...props} />;
}

function ScopedGoalField({ id, field, value, editable }: GoalFieldProps) {
  const router = useRouter();
  const [confirmed, setConfirmed] = useState<{ source: string | null; saved: string | null } | null>(null);
  const saved = confirmed?.source === value ? confirmed.saved : value;
  const [draft, setDraft] = useState(value ?? "");
  const [editing, setEditing] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const lock = useRef(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const baseline = useRef(value);
  if (confirmed && confirmed.source !== value) setConfirmed(null);
  const label = field === "title" ? "Titel" : "Beschreibung";
  function close() { setEditing(false); setError(""); requestAnimationFrame(() => trigger.current?.focus()); }
  const description = field === "description";
  const empty = description ? storedTaskDescriptionIsEmpty(saved) : !saved;
  const content = description && !empty
    ? <TaskDescriptionContent description={saved} />
    : <span className="whitespace-pre-wrap">{saved}</span>;
  if (!editable) return empty ? <p className="text-sm">Noch keine Beschreibung</p> : content;
  if (!editing && description && !empty) return <div className="flex min-w-0 items-start gap-2">
    <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">{content}</div>
    <button ref={trigger} type="button" className="inline-flex size-11 shrink-0 items-center justify-center text-[var(--sce-primary)]"
      aria-label="Beschreibung bearbeiten" onClick={() => { baseline.current = saved; setDraft(saved ?? ""); setEditing(true); }}>
      <Pencil size={15} aria-hidden />
    </button>
  </div>;
  return editing ? <form className={s.fieldEditor} onSubmit={async event => {
    event.preventDefault(); if (lock.current || (description && draft.trim().length > 20000)) return;
    const form = event.currentTarget;
    lock.current = true; setPending(true); setError("");
    try {
      const result = await saveField(id, field, baseline.current, draft.trim() || null);
      if (!form.isConnected) return;
      setConfirmed({ source: value, saved: result });
      setEditing(false); router.refresh(); requestAnimationFrame(() => trigger.current?.focus());
    } catch (err) { setError(err instanceof Error ? err.message : "Nicht gespeichert."); }
    finally { lock.current = false; setPending(false); }
  }} onKeyDown={event => { if (event.key === "Escape" && !pending) { event.preventDefault(); close(); } }}>
    {field === "description" ?
      <GoalDescriptionEditor label="Beschreibung" optional compact disabled={pending}
        inputId={"goal-description-" + id} initialStored={baseline.current} placeholder="Ziel beschreiben …"
        enableMentions mentionScope="tenant" deferEditorMount onSerializedChange={setDraft} /> :
      <input autoFocus aria-label={label} maxLength={180} required disabled={pending}
        value={draft} onChange={event => setDraft(event.target.value)} />}
    {description && draft.trim().length > 20000 && <p role="alert" className={s.inlineError}>Beschreibung inklusive Formatierung zu lang. Bitte kürzen.</p>}
    <div className={s.editorActions}>
      <button className={s.primary} disabled={pending || (description && draft.trim().length > 20000) || (field === "title" && !draft.trim()) || draft.trim() === (baseline.current ?? "")}>Speichern</button>
      <button type="button" disabled={pending} onClick={close}>Abbrechen</button>
    </div>
    {error && <span role="alert" className={s.inlineError}>{error}</span>}
  </form> : <button ref={trigger} className={s.fieldTrigger} type="button"
    aria-label={label + " bearbeiten"} onClick={() => { baseline.current = saved; setDraft(saved ?? ""); setEditing(true); }}>
    <span className="whitespace-pre-wrap">{empty ? label + " hinzufügen" : saved}</span>
    <Pencil size={15} aria-hidden />
  </button>;
}
