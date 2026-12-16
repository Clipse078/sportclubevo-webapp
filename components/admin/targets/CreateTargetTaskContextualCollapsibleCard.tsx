"use client";

import { useCallback, useState } from "react";

import SceClubDevelopmentContextualCreateCollapsibleShell from "@/components/sce/club-development/SceClubDevelopmentContextualCreateCollapsibleShell";
import { Button } from "@/components/ui/Button";

type Props = {
  targetId: string;
  canCreate: boolean;
  onPending: (pending: boolean) => void;
  onCreated: (id: string) => void;
  disabled?: boolean;
};

export default function CreateTargetTaskContextualCollapsibleCard({ targetId, canCreate, onCreated, onPending, disabled }: Props) {

  const [expanded, setExpanded] = useState(false);
  const [title, setTitle] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleCreate = useCallback(async () => {
    if (pending || disabled) return;
    const trimmed = title.trim();
    if (!trimmed) {
      setError("Titel ist erforderlich.");
      return;
    }
    onPending(true);
    setPending(true);
    setError(null);
    try {
      const res = await fetch(`/api/club-development/targets/${encodeURIComponent(targetId)}/tasks`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: trimmed }),
      });
      const json = (await res.json()) as { task?: { id: string }; error?: string };
      if (!res.ok) {
        setError(json.error ?? "Aufgabe konnte nicht erstellt werden.");
        return;
      }
      if (!json.task?.id) {
        setError("Keine Bestätigung erhalten. Bitte das Board vor einem neuen Versuch prüfen.");
        return;
      }
      setTitle("");
      setExpanded(false);
      onCreated(json.task.id);
    } catch {
      setError("Aufgabe konnte nicht erstellt werden.");
    } finally {
      onPending(false);
      setPending(false);
    }
  }, [disabled, onCreated, onPending, pending, targetId, title]);

  if (!canCreate) return null;

  return (
    <SceClubDevelopmentContextualCreateCollapsibleShell
      actionLabel="Aufgabe erstellen"
      contextLabel="Direkt mit diesem Ziel verknüpft"
      expanded={expanded}
      onExpandedChange={next=>{if (!pending) setExpanded(next)}}
      panelDomId={`target-task-create-${targetId}`}
      cardTestId="create-target-task-contextual-card"
      collapseToggleTestId="create-target-task-contextual-toggle"
    >
      <form className="space-y-3" onSubmit={e=>{e.preventDefault();void handleCreate()}}>
        <label className="block text-sm font-medium text-[var(--foreground)]" htmlFor="target-task-title">
          Titel
        </label>
        <input
          maxLength={500}
          id="target-task-title"
          className="w-full rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          disabled={pending}
        />
        {error ? <p role="alert" className="text-sm text-[var(--destructive)]">{error}</p> : null}
        <Button type="submit" disabled={pending || disabled}>
          {pending ? "Erstelle…" : "Aufgabe erstellen"}
        </Button>
      </form>
    </SceClubDevelopmentContextualCreateCollapsibleShell>
  );
}