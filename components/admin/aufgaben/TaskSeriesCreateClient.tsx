"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { TaskPriority, TaskSeriesWeekday } from "@prisma/client";
import { Plus, Trash2 } from "lucide-react";
import { cn } from "@/lib/cn";
import { SceWorkspaceChrome } from "@/components/sce/workspace/SceWorkspaceChrome";
import { SCE_DIALOG_WORKSPACE_PANEL } from "@/lib/shell/responsive-layout";
import type { TaskAssigneeOption } from "@/lib/tasks/queries";
import type { TaskOrgUnitPickerOption } from "@/lib/tasks/task-org-options";
import { createTaskSeriesAction } from "@/app/(admin)/dashboard/aufgaben/actions";
import { taskSeriesHref } from "@/lib/tasks/task-navigation";
import TaskOrgVisibilityFields from "./TaskOrgVisibilityFields";
import TaskPeopleMultiPicker from "./TaskPeopleMultiPicker";
import TaskPriorityField from "./TaskPriorityField";

type SubtaskDraft = {
  key: string;
  title: string;
  description: string;
  priority: TaskPriority;
  dueOffsetDays: number;
  assigneeUserIds: string[];
};

type Props = {
  assigneeOptions: TaskAssigneeOption[];
  orgUnitOptions: TaskOrgUnitPickerOption[];
  timeZone: string;
  backHref: string;
};

const WEEKDAYS: { value: TaskSeriesWeekday; label: string }[] = [
  { value: "MONDAY", label: "Montag" },
  { value: "TUESDAY", label: "Dienstag" },
  { value: "WEDNESDAY", label: "Mittwoch" },
  { value: "THURSDAY", label: "Donnerstag" },
  { value: "FRIDAY", label: "Freitag" },
  { value: "SATURDAY", label: "Samstag" },
  { value: "SUNDAY", label: "Sonntag" },
];

function newSubtask(): SubtaskDraft {
  return {
    key: crypto.randomUUID(),
    title: "",
    description: "",
    priority: "NORMAL",
    dueOffsetDays: 0,
    assigneeUserIds: [],
  };
}

export default function TaskSeriesCreateClient({
  orgUnitOptions,
  timeZone,
  backHref,
}: Props) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [frequency, setFrequency] = useState<"WEEKLY" | "MONTHLY">("WEEKLY");
  const [subtasks, setSubtasks] = useState<SubtaskDraft[]>([]);
  const [seriesAssigneeIds, setSeriesAssigneeIds] = useState<string[]>([]);

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    const form = e.currentTarget;
    const formData = new FormData(form);
    const visibility = formData.get("visibilityScope");
    const orgUnit = formData.get("orgUnitId");
    if (
      visibility === "ORG_UNIT" &&
      !(typeof orgUnit === "string" && orgUnit.trim())
    ) {
      setError("Bitte eine Organisationseinheit für «Organisationseinheit» wählen.");
      return;
    }
    formData.set("frequency", frequency);
    formData.set("timezone", timeZone);
    formData.set("assigneeUserIds", seriesAssigneeIds.join(","));
    formData.set(
      "subtaskTemplatesJson",
      JSON.stringify(
        subtasks
          .filter((s) => s.title.trim())
          .map(({ title, description, priority, dueOffsetDays, assigneeUserIds }) => ({
            title,
            description: description || null,
            priority,
            dueOffsetDays,
            assigneeUserIds,
          })),
      ),
    );

    startTransition(async () => {
      const result = await createTaskSeriesAction(formData);
      if (result.ok && result.seriesId) {
        router.push(taskSeriesHref(result.seriesId));
        return;
      }
      if (!result.ok) setError(result.message);
    });
  }

  return (
    <div className="mx-auto w-full max-w-[120rem] px-4 py-4 sm:px-6">
      <SceWorkspaceChrome
        breadcrumbs={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Aufgaben", href: backHref },
          { label: "Neue Serie" },
        ]}
        header={{
          title: "Wiederkehrende Aufgabe erstellen",
          description: "Serien-Vorlage für automatisch erzeugte Aufgaben.",
          secondaryActions: (
            <Link href={backHref} className="fca-button-secondary min-h-11 text-sm">
              Zurück
            </Link>
          ),
        }}
        density="dense"
      >
        <div
          className={cn(SCE_DIALOG_WORKSPACE_PANEL, "min-h-[60vh] w-full")}
          data-testid="task-series-create"
        >
        <form className="min-w-0 px-4 py-5 sm:px-6 [overflow-wrap:anywhere]" onSubmit={onSubmit}>
          {error ? (
            <p role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-900">
              {error}
            </p>
          ) : null}

          <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(16rem,22rem)]">
            <div className="min-w-0 space-y-4">
              <label className="block space-y-1">
                <span className="text-sm font-medium text-[var(--text-2)]">Titel *</span>
                <input name="title" required className="fca-input min-h-11 min-w-0 w-full" data-testid="series-create-title" />
              </label>
              <label className="block space-y-1">
                <span className="text-sm font-medium text-[var(--text-2)]">Beschreibung</span>
                <textarea name="description" rows={3} className="fca-input min-h-11 min-w-0 w-full" />
              </label>

              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-medium text-[var(--text-2)]">Unteraufgaben-Vorlagen</span>
                  <button
                    type="button"
                    className="inline-flex min-h-11 items-center gap-1 rounded-lg px-2 text-sm font-semibold text-[var(--sce-primary)] hover:bg-[var(--surface-2)]"
                    onClick={() => setSubtasks((prev) => [...prev, newSubtask()])}
                    data-testid="series-add-subtask-template"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Unteraufgabe hinzufügen
                  </button>
                </div>
                {subtasks.map((sub, index) => (
                  <div
                    key={sub.key}
                    className="rounded-lg border border-[var(--border)] bg-[var(--surface-2)]/30 p-3 space-y-2"
                  >
                    <div className="flex gap-2">
                      <input
                        aria-label={`Unteraufgabe ${index + 1}`}
                        className="fca-input min-h-11 min-w-0 flex-1"
                        placeholder={`Unteraufgabe ${index + 1}`}
                        value={sub.title}
                        onChange={(e) =>
                          setSubtasks((prev) =>
                            prev.map((s) => (s.key === sub.key ? { ...s, title: e.target.value } : s)),
                          )
                        }
                      />
                      <button
                        type="button"
                        className="inline-flex size-11 shrink-0 items-center justify-center rounded-xl text-[var(--text-2)] hover:bg-red-50 hover:text-red-800"
                        onClick={() => setSubtasks((prev) => prev.filter((s) => s.key !== sub.key))}
                        aria-label={`Unteraufgabe ${index + 1} entfernen`}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                    <div className="grid gap-2 sm:grid-cols-2">
                      <label className="text-xs text-[var(--muted)]">
                        Fälligkeit
                        <input
                          type="number"
                          className="fca-input mt-1 w-full"
                          value={sub.dueOffsetDays}
                          onChange={(e) =>
                            setSubtasks((prev) =>
                              prev.map((s) =>
                                s.key === sub.key
                                  ? { ...s, dueOffsetDays: Number(e.target.value) || 0 }
                                  : s,
                              ),
                            )
                          }
                        />
                        <span className="text-[0.65rem]">Tage relativ zum Serientermin (− vorher, + danach)</span>
                      </label>
                      <div className="text-xs text-[var(--muted)]">
                        Priorität
                        <div className="mt-1">
                          <TaskPriorityField
                            value={sub.priority}
                            omitName
                            onValueChange={(priority) =>
                              setSubtasks((prev) =>
                                prev.map((s) => (s.key === sub.key ? { ...s, priority } : s)),
                              )
                            }
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <aside className="min-w-0 space-y-3 rounded-xl border border-[var(--border)] bg-[var(--surface-2)]/25 p-4">
              <label className="block space-y-1">
                <span className="text-sm font-medium text-[var(--text-2)]">Priorität</span>
                <TaskPriorityField testId="series-create-priority" />
              </label>

              <label className="block space-y-1">
                <span className="text-sm font-medium text-[var(--text-2)]">Rhythmus</span>
                <select
                  value={frequency}
                  onChange={(e) => setFrequency(e.target.value as "WEEKLY" | "MONTHLY")}
                  className="fca-input min-h-11 min-w-0 w-full"
                  aria-label="Rhythmus"
                >
                  <option value="WEEKLY">Wöchentlich</option>
                  <option value="MONTHLY">Monatlich</option>
                </select>
              </label>

              <label className="block space-y-1">
                <span className="text-sm font-medium text-[var(--text-2)]">Intervall</span>
                <input name="intervalCount" type="number" min={1} defaultValue={1} className="fca-input min-h-11 min-w-0 w-full" />
              </label>

              {frequency === "WEEKLY" ? (
                <label className="block space-y-1">
                  <span className="text-sm font-medium text-[var(--text-2)]">Wochentag</span>
                  <select
                    name="weekday"
                    defaultValue="SUNDAY"
                    className="fca-input min-h-11 min-w-0 w-full"
                    required
                    aria-label="Wochentag"
                  >
                    {WEEKDAYS.map((d) => (
                      <option key={d.value} value={d.value}>
                        {d.label}
                      </option>
                    ))}
                  </select>
                </label>
              ) : (
                <label className="block space-y-1">
                  <span className="text-sm font-medium text-[var(--text-2)]">Tag im Monat (1–28)</span>
                  <input name="monthDay" type="number" min={1} max={28} defaultValue={1} className="fca-input min-h-11 min-w-0 w-full" required />
                </label>
              )}

              <label className="block space-y-1">
                <span className="text-sm font-medium text-[var(--text-2)]">Start</span>
                <input name="startsOn" type="date" className="fca-input min-h-11 min-w-0 w-full" />
              </label>

              <fieldset className="min-w-0">
                <legend className="mb-1 text-sm font-medium text-[var(--text-2)]">Fälligkeit (Uhrzeit)</legend>
                <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
                  <input aria-label="Stunde" name="dueHour" type="number" min={0} max={23} defaultValue={23} className="fca-input min-h-11 min-w-0 w-full" />
                  <span aria-hidden="true">:</span>
                  <input aria-label="Minute" name="dueMinute" type="number" min={0} max={59} defaultValue={59} className="fca-input min-h-11 min-w-0 w-full" />
                </div>
              </fieldset>

              <TaskPeopleMultiPicker
                label="Verantwortliche"
                fieldName="assigneeUserIds"
                selectedIds={seriesAssigneeIds}
                onSelectedIdsChange={setSeriesAssigneeIds}
                disabled={pending}
                testIdPrefix="series-create-assignees"
              />

              <TaskOrgVisibilityFields orgUnitOptions={orgUnitOptions} />

              <p className="text-[0.65rem] text-[var(--muted)]">Zeitzone: {timeZone}</p>

              <button type="submit" className="fca-button-primary min-h-11 w-full" disabled={pending} data-testid="series-create-submit">
                {pending ? "Wird erstellt…" : "Serie erstellen"}
              </button>
            </aside>
          </div>
        </form>
        </div>
      </SceWorkspaceChrome>
    </div>
  );
}
