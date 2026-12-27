"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Pencil } from "lucide-react";
import { EditableRecordHeading } from "@/components/sce/workspace/EditableRecordHeading";
import type { TargetStatus } from "@prisma/client";
import { formatTargetStatusLabel, TARGET_STATUS_LABELS } from "@/lib/targets/target-presentation";
import { clubDevelopmentFetchJson } from "@/lib/club-development/client-fetch";
import { sceStatusTone } from "@/lib/design-system/status-tone";
import s from "./DevelopmentTree.module.css";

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

export function GoalStatus({ id, title, status, editable }: {
  id: string; title: string; status: string; editable: boolean;
}) {
  const router = useRouter();
  const [current, setCurrent] = useState(status);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const locked = useRef(false);
  useEffect(() => setCurrent(status), [status]);
  const label = formatTargetStatusLabel(current);
  if (!editable || !(current in TARGET_STATUS_LABELS)) {
    return <span className={s.status} data-sce-status-tone={sceStatusTone(label)}>{label}</span>;
  }
  return <div className={s.statusField}>
    <select className={s.status} data-sce-status-tone={sceStatusTone(label)} aria-label={"Status · " + title}
      value={current} disabled={busy} aria-busy={busy} onChange={async event => {
        if (locked.current) return;
        locked.current = true; setBusy(true); setError("");
        try {
          const next = await saveField(id, "status", current, event.target.value);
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

export function GoalTextField({ id, field, value, editable }: {
  id: string; field: "title" | "description"; value: string | null; editable: boolean;
}) {
  const router = useRouter();
  const [saved, setSaved] = useState(value);
  const [draft, setDraft] = useState(value ?? "");
  const [editing, setEditing] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const lock = useRef(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const baseline = useRef(value);
  useEffect(() => setSaved(value), [value]);
  const label = field === "title" ? "Titel" : "Beschreibung";
  function close() { setEditing(false); setError(""); requestAnimationFrame(() => trigger.current?.focus()); }
  if (!editable) return <p className="whitespace-pre-wrap text-sm">{saved || "Noch keine Beschreibung"}</p>;
  return editing ? <form className={s.fieldEditor} onSubmit={async event => {
    event.preventDefault(); if (lock.current) return;
    lock.current = true; setPending(true); setError("");
    try {
      setSaved(await saveField(id, field, baseline.current, draft.trim() || null));
      setEditing(false); router.refresh(); requestAnimationFrame(() => trigger.current?.focus());
    } catch (err) { setError(err instanceof Error ? err.message : "Nicht gespeichert."); }
    finally { lock.current = false; setPending(false); }
  }} onKeyDown={event => { if (event.key === "Escape" && !pending) { event.preventDefault(); close(); } }}>
    {field === "description" ?
      <textarea autoFocus aria-label={label} rows={5} maxLength={20000} disabled={pending}
        value={draft} onChange={event => setDraft(event.target.value)} /> :
      <input autoFocus aria-label={label} maxLength={180} required disabled={pending}
        value={draft} onChange={event => setDraft(event.target.value)} />}
    <div className={s.editorActions}>
      <button className={s.primary} disabled={pending || (field === "title" && !draft.trim()) || draft.trim() === (baseline.current ?? "")}>Speichern</button>
      <button type="button" disabled={pending} onClick={close}>Abbrechen</button>
    </div>
    {error && <span role="alert" className={s.inlineError}>{error}</span>}
  </form> : <button ref={trigger} className={s.fieldTrigger} type="button"
    aria-label={label + " bearbeiten"} onClick={() => { baseline.current = saved; setDraft(saved ?? ""); setEditing(true); }}>
    <span className="whitespace-pre-wrap">{saved || label + " hinzufügen"}</span>
    <Pencil size={15} aria-hidden />
  </button>;
}
