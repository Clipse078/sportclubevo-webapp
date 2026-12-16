"use client";

import { Loader2 } from "lucide-react";
import { useState, useTransition } from "react";
import SceClubDevelopmentContextualCreateCollapsibleShell from "@/components/sce/club-development/SceClubDevelopmentContextualCreateCollapsibleShell";
import ClubDevelopmentFormError from "./ClubDevelopmentFormError";
import { CD_SPRINT_WORKSPACE_COPY } from "@/lib/club-development/product-copy";

type Props = {
  sprintId: string;
  disabled?: boolean;
  onCreated: (taskId: string) => void;
};

export default function SprintInlineTaskCreate({ sprintId, disabled, onCreated }: Props) {
  const [expanded, setExpanded] = useState(false);
  const [title, setTitle] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [retryTaskId, setRetryTaskId] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const submitCreate = () => {
    if (pending || disabled) return;
    const trimmed = title.trim();
    if (!retryTaskId && !trimmed) {
      setError("Titel ist erforderlich.");
      return;
    }
    setError(null);
    startTransition(async () => {
      const path = `/api/club-development/sprints/${encodeURIComponent(sprintId)}/tasks`;
      const unconfirmed = retryTaskId
        ? "Zuordnung nicht bestätigt. Bitte zuerst die Phase prüfen."
        : "Erstellung nicht bestätigt. Bitte vor einem neuen Versuch die Aufgaben prüfen.";
      let createdId: string;
      try {
        const res = await fetch(retryTaskId ? path : path + "/create", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(retryTaskId ? { taskId: retryTaskId } : { title: trimmed }),
        });
        const data = await res.json().catch(() => null);
        if (!res.ok) {
          setError(typeof data?.error === "string" ? data.error : unconfirmed);
          return;
        }
        if (retryTaskId) {
          if (data?.membership?.taskId !== retryTaskId || data.membership.sprintId !== sprintId) {
            setError(unconfirmed);
            return;
          }
          createdId = retryTaskId;
        } else {
          if (typeof data?.task?.id !== "string" || !data.task.id) {
            setError(unconfirmed);
            return;
          }
          createdId = data.task.id;
          if (res.status === 207 || data.sprintAllocated !== true) {
            setRetryTaskId(data.task.id);
            setInfo(typeof data.allocationError === "string"
              ? data.allocationError
              : CD_SPRINT_WORKSPACE_COPY.phaseAssignmentFailed);
            return;
          }
        }
      } catch {
        setError(unconfirmed);
        return;
      }
      setRetryTaskId(null);
      setInfo(null);
      setTitle("");
      setExpanded(false);
      onCreated(createdId);
    });
  };

  return (
    <div className="mt-3" data-testid="sprint-inline-task-create">
      <SceClubDevelopmentContextualCreateCollapsibleShell
        actionLabel={CD_SPRINT_WORKSPACE_COPY.createNewTaskInPhase}
        expanded={expanded}
        onExpandedChange={(open) => {
          if (pending || (disabled && open)) return;
          setExpanded(open);
        }}
        panelDomId="sprint-inline-task-create-body"
        cardTestId="sprint-inline-task-create-card"
        collapseToggleTestId="sprint-inline-task-create-toggle"
      >
        <form className="space-y-3 p-3" onSubmit={(event) => { event.preventDefault(); submitCreate(); }}>
          {error ? <ClubDevelopmentFormError message={error} /> : null}
          {retryTaskId ? (
            <div role="status" className="space-y-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-950">
              <p>Aufgabe «{title.trim()}» erstellt. {info}</p>
              <button type="button" disabled={pending || disabled}
                className="min-h-11 underline"
                onClick={() => {
                  setRetryTaskId(null);
                  setInfo(null);
                  setTitle("");
                  setError(null);
                }}>
                Ohne Zuordnung fortfahren
              </button>
            </div>
          ) : null}
          <input
            aria-label="Titel der Aufgabe"
            hidden={Boolean(retryTaskId)}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            disabled={pending || disabled}
            placeholder="Titel der Aufgabe"
            className="min-h-11 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm"
          />
          <button
            type="submit"
            disabled={pending || disabled}
            className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-[var(--sce-primary)] bg-[var(--sce-primary)] px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50"
          >
            {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            {retryTaskId ? "Erneut zuordnen" : CD_SPRINT_WORKSPACE_COPY.addTaskToPhase}
          </button>
        </form>
      </SceClubDevelopmentContextualCreateCollapsibleShell>
    </div>
  );
}