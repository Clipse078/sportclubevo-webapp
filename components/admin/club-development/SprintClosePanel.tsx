"use client";

import { ChevronDown, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useTransition } from "react";
import type { DevelopmentSprintGoalResult, TaskStatus } from "@prisma/client";
import { clubDevelopmentFetchJson } from "@/lib/club-development/client-fetch";
import ClubDevelopmentFormError from "./ClubDevelopmentFormError";
import type { UnfinishedTaskDisposition } from "@/lib/club-development/sprints/sprint-close-types";
import { CD_SPRINT_WORKSPACE_COPY } from "@/lib/club-development/product-copy";

type MembershipPreview = {
  taskId: string;
  title: string;
  status: TaskStatus;
};

type FutureSprintOption = { id: string; title: string };

type Props = {
  sprintId: string;
  memberships: MembershipPreview[];
  inline?: boolean;
};

const GOAL_RESULTS: { value: DevelopmentSprintGoalResult; label: string }[] = [
  { value: "ACHIEVED", label: "Ziel erreicht" },
  { value: "PARTLY_ACHIEVED", label: "Ziel teilweise erreicht" },
  { value: "NOT_ACHIEVED", label: "Ziel nicht erreicht" },
];

const DEFAULT_DISPOSITIONS: { value: UnfinishedTaskDisposition; label: string }[] = [
  { value: "BACKLOG", label: "Offene Aufgaben ins Backlog zurückgeben" },
  { value: "RETAIN_HISTORICAL", label: "Offene Aufgaben in der Umsetzungsphase vermerken (historisch)" },
  { value: "FUTURE_SPRINT", label: `Offene Aufgaben in eine ${CD_SPRINT_WORKSPACE_COPY.futurePhase} verschieben` },
];

export default function SprintClosePanel(props: Props) {
  return <SprintClosePanelState key={props.sprintId} {...props} />;
}

function SprintClosePanelState({ sprintId, memberships, inline = false }: Props) {
  const router = useRouter();
  const [expanded, setExpanded] = useState(false);
  const [goalResult, setGoalResult] = useState<DevelopmentSprintGoalResult>("PARTLY_ACHIEVED");
  const [reviewNotes, setReviewNotes] = useState("");
  const [defaultDisposition, setDefaultDisposition] =
    useState<UnfinishedTaskDisposition | null>(null);
  const [moveTargets, setMoveTargets] = useState<Record<string, string>>({});
  const [futureSprints, setFutureSprints] = useState<FutureSprintOption[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const { finished, unfinished, cancelled } = useMemo(() => {
    const finishedRows = memberships.filter((m) => m.status === "DONE");
    const unfinishedRows = memberships.filter((m) => m.status !== "DONE" && m.status !== "CANCELLED");
    return { finished: finishedRows, unfinished: unfinishedRows, cancelled: memberships.filter((m) => m.status === "CANCELLED") };
  }, [memberships]);

  const [targetError, setTargetError] = useState(false);
  const [retry, setRetry] = useState(0);
  const needsTargets = expanded && defaultDisposition === "FUTURE_SPRINT" && unfinished.length > 0;

  const targetRequest = JSON.stringify([needsTargets, sprintId, retry]);
  const [previousTargetRequest, setPreviousTargetRequest] = useState(targetRequest);
  if (previousTargetRequest !== targetRequest) {
    setPreviousTargetRequest(targetRequest);
    setTargetError(false);
    setFutureSprints(null);
  }

  useEffect(() => {
    if (!needsTargets) return;
    const controller = new AbortController();
    void clubDevelopmentFetchJson<{ sprints: (FutureSprintOption & { status: string })[] }>(
      "/api/club-development/sprints", { signal: controller.signal },
    ).then((result) => {
      if (controller.signal.aborted) return;
      if (!result.ok || !Array.isArray(result.data?.sprints)) {
        setTargetError(true);
        return;
      }
      const options = result.data.sprints.filter((s) => s.id !== sprintId && s.status !== "COMPLETED");
      const ids = new Set(options.map((s) => s.id));
      setMoveTargets((prev) => Object.fromEntries(Object.entries(prev).filter(([, id]) => ids.has(id))));
      setFutureSprints(options);
    });
    return () => controller.abort();
  }, [needsTargets, sprintId, retry]);

  const missingTargets = needsTargets
    ? unfinished.filter((row) => !moveTargets[row.taskId]).length
    : 0;
  const needsChoice = unfinished.length > 0 && defaultDisposition === null;
  const blocked = needsChoice || (needsTargets && (!futureSprints?.length || missingTargets > 0));

  const submitClose = () => {
    if (pending || message || blocked) return;
    setError(null);
    setMessage(null);
    startTransition(async () => {
      const taskDestinations =
        defaultDisposition === "FUTURE_SPRINT"
          ? unfinished
              .filter((row) => moveTargets[row.taskId])
              .map((row) => ({
                taskId: row.taskId,
                disposition: "FUTURE_SPRINT" as const,
                moveToSprintId: moveTargets[row.taskId],
              }))
          : undefined;

      const result = await clubDevelopmentFetchJson<{ report: { finishedCount: number; unfinishedCount: number; snapshot?: { unfinishedTasks?: { statusAtClose: string }[] } } }>(`/api/club-development/sprints/${encodeURIComponent(sprintId)}/close`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          goalResult,
          reviewNotes: reviewNotes.trim() || null,
          defaultUnfinishedDisposition: unfinished.length ? defaultDisposition : "BACKLOG",
          taskDestinations,
        }),
      });
      if (!result.ok) {
        setError(result.status === null ? "Abschluss nicht bestätigt. Bitte die Planung neu laden." : result.message);
        return;
      }
      const report = result.data?.report;
      if (!Number.isInteger(report?.finishedCount) || !Number.isInteger(report?.unfinishedCount)) {
        setError("Abschluss nicht bestätigt. Bitte die Planung neu laden.");
        return;
      }
      const archived = report.snapshot?.unfinishedTasks?.filter((task) => task.statusAtClose === "CANCELLED").length ?? 0;
      setMessage(
        `Umsetzungsphase abgeschlossen. Erledigt: ${report.finishedCount}, offen: ${Math.max(0, report.unfinishedCount - archived)}.`,
      );
      for (const id of new Set([null, ...(taskDestinations?.map((row) => row.moveToSprintId) ?? [])])) {
        window.dispatchEvent(new CustomEvent("sce:phase-tasks", { detail: id }));
      }
      router.refresh();
    });
  };

  return (
    <section
      id={inline ? "close-"+sprintId : "sprint-close-panel"}
      className="rounded-xl border border-[var(--border)] bg-[var(--surface-2)]/50"
      data-testid="sprint-close-panel"
    >
      <button
        type="button"
        aria-expanded={expanded} disabled={pending} onClick={() => setExpanded(!expanded)}
        className="flex w-full items-center justify-between gap-2 px-4 py-3 text-left"
      >
        <span className="text-sm font-semibold text-[var(--foreground)]">{CD_SPRINT_WORKSPACE_COPY.closePhase}</span>
        <ChevronDown className={`h-4 w-4 text-[var(--muted)] transition ${expanded ? "rotate-180" : ""}`} />
      </button>
      {expanded ? (
        <div className="space-y-4 border-t border-[var(--border)] p-4">
          <fieldset disabled={pending || !!message} className="min-w-0 space-y-4 [overflow-wrap:anywhere]">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <p className="text-xs font-medium text-[var(--muted)]">Erledigte Aufgaben ({finished.length})</p>
                <ul className="mt-1 text-sm text-[var(--text-2)]">
                  {finished.length === 0 ? (
                    <li className="text-[var(--muted)]">Keine</li>
                  ) : (
                    finished.map((t) => <li key={t.taskId}>{t.title}</li>)
                  )}
                </ul>
              </div>
              <div>
                <p className="text-xs font-medium text-[var(--muted)]">Offene Aufgaben ({unfinished.length})</p>
                <ul className="mt-1 text-sm text-[var(--text-2)]">
                  {unfinished.length === 0 ? (
                    <li className="text-[var(--muted)]">Keine</li>
                  ) : (
                    unfinished.map((t) => <li key={t.taskId}>{t.title}</li>)
                  )}
                </ul>
              </div>
            </div>

            {cancelled.length > 0 && (
              <p className="text-sm text-[var(--muted)]">
                Abgebrochene Aufgaben bleiben in dieser Phase ({cancelled.length}).
              </p>
            )}
            <fieldset className="space-y-2">
              <legend className="text-xs font-medium text-[var(--muted)]">Zielergebnis</legend>
              {GOAL_RESULTS.map((opt) => (
                <label key={opt.value} className="flex min-h-11 items-center gap-2 text-sm">
                  <input
                    type="radio"
                    className="size-4 shrink-0 accent-[var(--sce-primary)]"
                    name={"goalResult-"+sprintId}
                    checked={goalResult === opt.value}
                    onChange={() => setGoalResult(opt.value)}
                  />
                  {opt.label}
                </label>
              ))}
            </fieldset>

            {unfinished.length > 0 ? <fieldset className="space-y-2">
              <legend className="text-xs font-medium text-[var(--muted)]">Umgang mit offenen Aufgaben</legend>
              {needsChoice && <p className="text-sm text-[var(--text-2)]">Wähle vor dem Abschluss, was mit den offenen Aufgaben passiert.</p>}
              {DEFAULT_DISPOSITIONS.map((opt) => (
                <label key={opt.value} className="flex min-h-11 cursor-pointer items-center gap-2 text-sm">
                  <input
                    type="radio"
                    className="size-4 shrink-0 accent-[var(--sce-primary)]"
                    name={"disposition-"+sprintId}
                    checked={defaultDisposition === opt.value}
                    onChange={() => setDefaultDisposition(opt.value)}
                  />
                  {opt.label}
                </label>
              ))}
            </fieldset> : null}

            {needsTargets ? (
              <div className="space-y-2">
                <p className="text-xs font-medium text-[var(--muted)]">{CD_SPRINT_WORKSPACE_COPY.closeTargetPhasePerTask}</p>
                {targetError ? (
                  <div role="alert">
                    Zielphasen konnten nicht geladen werden.{" "}
                    <button type="button" className="min-h-11 underline" onClick={() => setRetry((n) => n + 1)}>
                      Erneut versuchen
                    </button>
                  </div>
                ) : !futureSprints ? (
                  <p role="status">Zielphasen werden geladen …</p>
                ) : !futureSprints.length ? (
                  <p role="status">Keine Zielphase verfügbar. Lege eine weitere Phase an oder wähle eine andere Option.</p>
                ) : (
                  <>
                    {unfinished.length > 1 ? (
                      <label className="flex flex-wrap items-center gap-2 text-sm font-medium">
                        Zielphase für alle
                        <select
                          className="min-h-11 max-w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-2"
                          value={unfinished.every((row) => moveTargets[row.taskId] === moveTargets[unfinished[0].taskId])
                            ? moveTargets[unfinished[0].taskId] ?? "" : ""}
                          onChange={(event) => {
                            const id = event.currentTarget.value;
                            setMoveTargets(Object.fromEntries(unfinished.map((row) => [row.taskId, id])));
                          }}
                        >
                          <option value="">{missingTargets === unfinished.length ? "Phase wählen" : "Individuell"}</option>
                          {futureSprints.map((s) => <option key={s.id} value={s.id}>{s.title}</option>)}
                        </select>
                      </label>
                    ) : null}
                    <p role="status" className="text-sm text-[var(--muted)]">
                      {unfinished.length - missingTargets} von {unfinished.length} zugeordnet
                    </p>
                    {unfinished.map((row) => (
                      <label key={row.taskId} className="flex flex-wrap items-center gap-2 text-sm">
                        <span className="min-w-[8rem]">{row.title}</span>
                        <select
                          className="min-h-11 max-w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-sm"
                          value={moveTargets[row.taskId] ?? ""}
                          onChange={(e) =>
                            setMoveTargets({ ...moveTargets, [row.taskId]: e.currentTarget.value })
                          }
                        >
                          <option value="">{CD_SPRINT_WORKSPACE_COPY.chooseTargetPhase}</option>
                          {futureSprints.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.title}
                            </option>
                          ))}
                        </select>
                      </label>
                    ))}
                  </>
                )}
              </div>
            ) : null}

            <label className="block">
              <span className="mb-1 block text-xs font-medium text-[var(--muted)]">Review-Notizen (optional)</span>
              <textarea
                value={reviewNotes}
                onChange={(e) => setReviewNotes(e.target.value)}
                rows={3}
                className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm"
              />
            </label>

            <p className="text-sm font-medium">Der Abschluss ist endgültig. Offene Aufgaben bleiben offen.</p>
          </fieldset>
          {error ? <ClubDevelopmentFormError message={error} /> : null}
          <CloseActions pending={pending} blocked={blocked} message={message} onSubmit={submitClose} />
        </div>
      ) : null}
    </section>
  );
}

function CloseActions({
  pending,
  blocked,
  message,
  onSubmit,
}: {
  pending: boolean;
  blocked: boolean;
  message: string | null;
  onSubmit: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <button
        type="button"
        onClick={onSubmit}
        disabled={pending || blocked || !!message}
        className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[var(--sce-primary)] bg-[var(--sce-primary)] px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
      >
        {pending && !message ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
        {CD_SPRINT_WORKSPACE_COPY.closePhase}
      </button>
      {message ? <p role="status" className="text-xs text-[var(--sce-success)]">{message}</p> : null}
    </div>
  );
}