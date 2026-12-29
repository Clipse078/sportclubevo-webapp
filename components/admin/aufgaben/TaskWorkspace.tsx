"use client";

import { notifyPersonalTaskChange } from "@/lib/tasks/notify-personal-task-change";
import ArchiveHistory from "@/components/admin/club-development/ArchiveHistory";
import { sceStatusTone } from "@/lib/design-system/status-tone";
import { PersonAvatar } from "@/components/shared/PersonAvatar";
import { PersonPreview } from "@/components/shared/PersonPreview";


import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useCallback,
  useMemo,
  useRef,
  useState,
  useTransition,
} from "react";
import type { TaskContextType, TaskStatus } from "@prisma/client";
import {
  ArrowLeft, Pencil, Target, Link2,
  MoreHorizontal,
  Repeat2,
  X,
} from "lucide-react";
import { cn } from "@/lib/cn";
import { SceModalOverlay } from "@/components/ui/SceModalOverlay";
import {
  SCE_DIALOG_BODY,
  SCE_DIALOG_HEADER,
  SCE_DIALOG_WORKSPACE_PANEL,
} from "@/lib/shell/responsive-layout";
import { useSceModalDialog } from "@/lib/ui/use-sce-modal-dialog";
import { presentTaskDeadline } from "@/lib/tasks/management-deadline";
import { formatAssigneeName } from "@/lib/tasks/management-labels";
import TaskPeopleMultiPicker from "./TaskPeopleMultiPicker";
import PriorityMenu from "./PriorityMenu";
import TaskPriorityField from "./TaskPriorityField";
import { TaskPriorityIconLabel } from "./TaskPriorityPresentation";
import { taskStatusBadgeClass, taskStatusPresentation } from "@/lib/tasks/management-presentation";
import TaskStatusLabel from "./TaskStatusLabel";
import { TASK_CREATOR_UNAVAILABLE_LABEL } from "@/lib/tasks/task-creator-labels";
import type { TaskDto } from "@/lib/tasks/types";
import {
  assignAufgabeAction,
  cancelAufgabeAction,
  completeAufgabeAction,
  createSubtaskAction,
  updateAufgabeDescriptionAction,
  updateAufgabePriorityAction,
  updateAufgabeStatusAction,
  updateAufgabeTitleAction,
  updateAufgabeContextAction,
} from "@/app/(admin)/dashboard/aufgaben/actions";
import type { TaskWorkspaceViewProps } from "@/lib/tasks/task-workspace-view-props";
import { taskSeriesHref, taskWorkspaceHref } from "@/lib/tasks/task-navigation";
import { TaskFollowControl } from "@/components/admin/aufgaben/TaskFollowControl";
import { TaskDocumentReferencesSection } from "@/components/admin/aufgaben/TaskDocumentReferencesSection";
import type { TaskContextPresentation } from "@/lib/tasks/context-presentation";
import TaskContextField from "./TaskContextField";
import TaskOrgVisibilityEditor from "./TaskOrgVisibilityEditor";
import { TaskDeadlineReminderEditor } from "./TaskDeadlineReminderEditor";
import { TaskActivitySection } from "./TaskActivitySection";
import TaskDescriptionEditor from "./TaskDescriptionEditor";
import TaskDescriptionContent from "./TaskDescriptionContent";
import {
  documentFromStoredTaskDescription,
  serializeTaskDescriptionForStorage,
  storedTaskDescriptionIsEmpty,
} from "@/lib/tasks/task-description";
import { TaskWorkspaceAssociationsSection } from "./TaskWorkspaceAssociationsSection";
import { taskWorkspaceContextSectionLabel } from "@/lib/tasks/task-workspace-context-section-labels";
import { CD_TASK_WORKSPACE_COPY } from "@/lib/club-development/product-copy";
import DevelopmentTicket from "@/components/admin/club-development/DevelopmentTicket";
import { PageShell } from "@/components/ui/page";
import { DetailPagePattern } from "@/components/ui/patterns";
import CompletionCount from "@/components/admin/club-development/CompletionCount";
import { EditableRecordHeading } from "@/components/sce/workspace/EditableRecordHeading";
import { TaskDeleteControl } from "./TaskDeleteControl";
import SceClubDevelopmentSectionShell from "@/components/admin/club-development/SceClubDevelopmentSectionShell";
import VereinsentwicklungTaskStatusControl from "@/components/admin/club-development/VereinsentwicklungTaskStatusControl";

const drawerTitleClass = "text-lg font-semibold leading-snug [overflow-wrap:anywhere] text-[var(--foreground)]";

function InlineTitle({ task, canEdit, page = false }: { task: TaskDto; canEdit: boolean; page?: boolean }) {
  if (!canEdit) return <h1 className={drawerTitleClass}>{task.title}</h1>;
  return (
    <EditableRecordHeading title={task.title} label="Aufgabentitel" maxLength={500}
      className={page ? undefined : drawerTitleClass} testId="task-workspace-title"
      onSave={async (before, title) => {
        const data = new FormData();
        data.set("taskId", task.id);
        data.set("title", title);
        data.set("before", before ?? task.title);
        const result = await updateAufgabeTitleAction(data);
        if (!result.ok) throw new Error(result.message);
        notifyPersonalTaskChange();
        return title;
      }}
    />
  );
}

function TaskContextSection({
  taskId,
  context,
  contextType,
  goalTaskCount,
  canEdit,
}: {
  taskId: string;
  context: TaskContextPresentation | null;
  contextType: TaskContextType | null;
  goalTaskCount?: TaskWorkspaceViewProps["bundle"]["goalTaskCount"];
  canEdit: boolean;
}) {
  const sectionLabel = taskWorkspaceContextSectionLabel(contextType ?? undefined);
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [pending, startTransition] = useTransition();

  if (!context && !canEdit) return null;

  if (editing && canEdit) {
    return (
      <section className="py-2">
        <p className="text-[0.6875rem] font-semibold uppercase tracking-wide text-[var(--muted)]">
          {sectionLabel}
        </p>
        <form
          className="mt-2 space-y-2"
          action={(formData) => {
            startTransition(async () => {
              formData.set("taskId", taskId);
              const result = await updateAufgabeContextAction(formData);
              if (result.ok) {
                setEditing(false);
                router.refresh();
              }
            });
          }}
        >
          <TaskContextField
            initialContextType={null}
            initialContextId={null}
            disabled={pending}
          />
          <div className="flex flex-wrap gap-2">
            <button type="submit" className="fca-button-primary text-xs" disabled={pending}>
              Speichern
            </button>
            <button
              type="button"
              className="fca-button-secondary text-xs"
              disabled={pending}
              onClick={() => setEditing(false)}
            >
              Abbrechen
            </button>
            {context ? (
              <button
                type="button"
                className="fca-button-secondary text-xs text-red-300"
                disabled={pending}
                onClick={() => {
                  startTransition(async () => {
                    const fd = new FormData();
                    fd.set("taskId", taskId);
                    fd.set("removeContext", "true");
                    await updateAufgabeContextAction(fd);
                    setEditing(false);
                    router.refresh();
                  });
                }}
              >
                Kontext entfernen
              </button>
            ) : null}
          </div>
        </form>
      </section>
    );
  }

  if (!context) {
    return canEdit ? (
      <section className="rounded-lg border border-dashed border-[var(--border)]/60 px-3 py-2.5">
        <button
          type="button"
          className="text-sm text-[var(--sce-primary)] hover:underline"
          onClick={() => setEditing(true)}
        >
          {sectionLabel} hinzufügen
        </button>
      </section>
    ) : null;
  }

  return (
    <section className="min-w-0 py-1">
      <div className={cn("flex min-w-0 items-center gap-2 text-sm", goalTaskCount && "flex-wrap sm:flex-nowrap")}>
        <span className="inline-flex shrink-0 items-center gap-1.5 font-semibold">
          {contextType === "TARGET" ? <Target size={16} className="text-[var(--sce-primary)]"/> : <Link2 size={16}/>}
          <span className="hidden sm:inline">{contextType === "TARGET" ? "Ziel" : sectionLabel}</span>
        </span>
        {context.publicReference && <span className="shrink-0 rounded-md bg-[var(--surface-2)] px-1.5 [&_button]:min-h-11">
          <DevelopmentTicket reference={context.publicReference}/>
        </span>}
        {context.href ? (
          <Link href={context.href} className="min-h-11 min-w-0 flex-1 truncate py-3 font-medium text-[var(--sce-primary)] hover:underline focus:whitespace-normal"
            title={context.title ?? context.typeLabel} aria-label={sectionLabel+" · "+(context.title ?? context.typeLabel)+" öffnen"}>
            {context.title ?? context.typeLabel}
          </Link>
        ) : (
          <span className="min-w-0 flex-1 truncate text-[var(--text-2)]" title={context.title ?? context.typeLabel}>
            {context.title ?? context.typeLabel}
          </span>
        )}
        {context.subtitle && <span className="hidden max-w-[25%] truncate text-xs text-[var(--muted)] xl:block" title={context.subtitle}>{context.subtitle}</span>}
        {goalTaskCount && (
          <span className="order-last basis-full sm:order-none sm:basis-auto">
            <CompletionCount count={goalTaskCount} />
          </span>
        )}
        {canEdit && (
          <button type="button" className="grid size-11 shrink-0 place-items-center rounded-lg hover:bg-[var(--surface-2)]"
            aria-label="Verknüpfung bearbeiten" title="Verknüpfung bearbeiten" onClick={() => setEditing(true)}>
            <Pencil size={16}/>
          </button>
        )}
      </div>
    </section>
  );
}

function InlineDescription({
  task,
  canEdit,
}: {
  task: TaskDto;
  canEdit: boolean;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [document, setDocument] = useState(() => documentFromStoredTaskDescription(task.description));
  const [pending, startTransition] = useTransition();

  function save() {
    if (!canEdit || pending) return;
    const serialized = serializeTaskDescriptionForStorage(document) ?? "";
    startTransition(async () => {
      const fd = new FormData();
      fd.set("taskId", task.id);
      fd.set("description", serialized);
      const result = await updateAufgabeDescriptionAction(fd);
      if (result.ok) {
        setEditing(false);
        router.refresh();
      }
    });
  }

  const empty = storedTaskDescriptionIsEmpty(task.description);

  if (!canEdit && empty) {
    return null;
  }

  if (!canEdit) {
    return (
      <TaskDescriptionContent
        description={task.description}
        data-testid="task-workspace-description"
      />
    );
  }

  if (!editing) {
    return (
      <button
        type="button"
        className={cn(
          "w-full rounded-lg border border-transparent px-2 py-2 text-left text-sm hover:border-[var(--border)] hover:bg-[var(--surface-2)]/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sce-primary)]",
          empty && "text-[var(--muted)] italic",
        )}
        onClick={() => {
          setDocument(documentFromStoredTaskDescription(task.description));
          setEditing(true);
        }}
        data-testid="task-workspace-description"
      >
        {empty ? (
          "Beschreibung hinzufügen"
        ) : (
          <TaskDescriptionContent description={task.description} className="text-sm text-[var(--text-2)]" />
        )}
      </button>
    );
  }

  return (
    <div
      className="space-y-2"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          save();
        }
      }}
      data-testid="task-workspace-description-input"
    >
      <TaskDescriptionEditor
        value={document}
        onChange={setDocument}
        disabled={pending}
        minHeightClassName="min-h-[10rem]"
      />
    </div>
  );
}

function AssigneeEditor({
  task,
  canAssign,
  onAssign,
  pending,
}: {
  task: TaskDto;
  canAssign: boolean;
  pending: boolean;
  onAssign: (userIds: string[]) => void;
}) {
  const initialKnown = useMemo(
    () =>
      task.assignees.map((a) => ({
        userId: a.userId,
        firstName: a.firstName,
        lastName: a.lastName,
        email: "",
        displayName: a.displayName,
        imageUrl: a.imageUrl,
      })),
    [task.assignees],
  );
  const [selectedIds, setSelectedIds] = useState(() => task.assignees.map((a) => a.userId));

  if (!canAssign) {
    return <AssigneeAvatars assignees={task.assignees} />;
  }

  return (
    <TaskPeopleMultiPicker
      label="Verantwortlich"
      fieldName="assigneeUserIds"
      selectedIds={selectedIds}
      onSelectedIdsChange={(ids) => {
        setSelectedIds(ids);
        onAssign(ids);
      }}
      disabled={pending}
      hideLabel
      omitHiddenField
      initialKnown={initialKnown}
      testIdPrefix="task-workspace-assignees"
    />
  );
}

function AssigneeAvatars({ assignees }: { assignees: TaskDto["assignees"] }) {
  if (assignees.length === 0) {
    return <span className="text-sm text-[var(--muted)]">Nicht zugewiesen</span>;
  }
  const visible = assignees.slice(0, 3);
  const overflow = assignees.length - visible.length;
  return (
    <div className="flex flex-wrap items-center gap-2">
      {visible.map((a) => (
        <span
          key={a.userId}
          className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface-2)]/50 px-2 py-0.5 text-xs text-[var(--text-2)]"
        >
          {a.resolvedPerson ? <PersonPreview name={formatAssigneeName(a.firstName, a.lastName, a.displayName)}
            imageUrl={a.imageUrl} size={20} contextLabel="Verantwortlich" /> : <>
            <PersonAvatar name={formatAssigneeName(a.firstName, a.lastName, a.displayName)} imageUrl={a.imageUrl} size={20} />
            {formatAssigneeName(a.firstName, a.lastName, a.displayName)}
          </>}
        </span>
      ))}
      {overflow > 0 ? (
        <span className="text-xs text-[var(--muted)]">+{overflow}</span>
      ) : null}
    </div>
  );
}

function SubtaskCreateInline({
  parentTaskId,
  canCreate,
}: {
  parentTaskId: string;
  canCreate: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [assigneeIds, setAssigneeIds] = useState<string[]>([]);

  if (!canCreate) return null;

  function submit(formData: FormData) {
    setError(null);
    formData.set("parentTaskId", parentTaskId);
    startTransition(async () => {
      const result = await createSubtaskAction(formData);
      if (result.ok) {
        notifyPersonalTaskChange();
        setOpen(false);
        router.refresh();
      } else {
        setError(result.message);
      }
    });
  }

  if (!open) {
    return (
      <button
        type="button"
        className="mt-2 text-sm font-medium text-[var(--sce-primary)] hover:underline"
        onClick={() => setOpen(true)}
        data-testid="task-workspace-subtask-add"
      >
        + Teilaufgabe hinzufügen
      </button>
    );
  }

  return (
    <form action={submit} className="mt-3 space-y-2 rounded-lg border border-[var(--border)] p-3">
      {error ? <p className="text-xs text-red-300">{error}</p> : null}
      <input name="title" required className="fca-input w-full text-sm" placeholder="Titel" />
      <TaskPeopleMultiPicker
        label="Verantwortlich"
        fieldName="assigneeUserIds"
        selectedIds={assigneeIds}
        onSelectedIdsChange={setAssigneeIds}
        disabled={pending}
        addButtonLabel="Verantwortliche hinzufügen"
        testIdPrefix="task-workspace-subtask-assignees"
      />
      <div className="grid gap-2 sm:grid-cols-2">
        <input type="date" name="dueAt" className="fca-input text-sm" />
        <TaskPriorityField disabled={pending} testId="task-workspace-subtask-priority" />
      </div>
      <div className="flex justify-end gap-2">
        <button
          type="button"
          className="fca-button-secondary text-xs"
          onClick={() => setOpen(false)}
          disabled={pending}
        >
          Abbrechen
        </button>
        <button type="submit" className="fca-button-primary text-xs" disabled={pending}>
          Hinzufügen
        </button>
      </div>
    </form>
  );
}

export function TaskWorkspacePanel({
  bundle,
  orgUnitOptions,
  orgUnitDisplayLabel,
  locale,
  timeZone,
  backHref,
  returnContextLabel,
  presentation,
  currentUserId,
  onClose,
}: TaskWorkspaceViewProps) {
  const router = useRouter();
  const {
    task,
    parentTask,
    subtasks,
    progress,
    effectiveStatus,
    openSubtaskCount,
    nextSubtaskDueAt,
    seriesRecurrenceLabel,
    seriesId,
    seriesTitle,
    canOpenSeriesWorkspace,
    context,
    creator,
    capabilities,
    follow,
    documentReferences,
    accessGrants,
    associations,
  } = bundle;
  const actionsButton = useRef<HTMLButtonElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const deadline = presentTaskDeadline({
    dueAt: task.dueAt,
    status: task.status,
    locale,
    timeZone,
  });
  const displayStatus = !task.parentTaskId ? effectiveStatus : task.status;
  const vereinsentwicklungStatusSurface = backHref.includes("/vereinsleitung");

  const runAction = useCallback(
    (runner: () => Promise<{ ok: boolean; message?: string }>) => {
      setActionError(null);
      startTransition(async () => {
        const result = await runner();
        if (!result.ok && result.message) {
          setActionError(result.message);
        } else if (result.ok) {
          notifyPersonalTaskChange();
          router.refresh();
        }
        setMenuOpen(false);
      });
    },
    [router],
  );

  function navigateToTask(id: string) {
    router.push(taskWorkspaceHref(id, { returnTo: backHref }));
  }

  function handleClose() {
    if (onClose) {
      onClose();
      return;
    }
    router.push(backHref);
  }

  const headerStatus = (
    <span data-sce-status-tone={sceStatusTone(displayStatus)} className={cn("shrink-0", taskStatusBadgeClass(displayStatus))}>
      <TaskStatusLabel status={displayStatus} />
    </span>
  );

  const isModal = presentation === "modal";
  const isPage = presentation === "page";

  const showComplete =
    capabilities.canComplete && task.status !== "DONE" && task.status !== "CANCELLED";
  const showCancel = capabilities.canCancel && task.status !== "CANCELLED";
  const showDelete = capabilities.canDeletePermanently;
  const showDeleteGapHint = capabilities.showDeletePermissionGapHint;
  const showDeletionSection = showDelete || showDeleteGapHint;
  const hasOverflowMenu = showComplete || showCancel || showDeletionSection;

  const overflowMenu = hasOverflowMenu ? (
    <div
      className="relative"
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !menuOpen) return;
        event.preventDefault();
        event.stopPropagation();
        setMenuOpen(false);
        actionsButton.current?.focus();
      }}
      onBlur={(event) => {
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setMenuOpen(false);
      }}
    >
      <button
        ref={actionsButton}
        type="button"
        className="inline-flex size-10 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-2)]"
        aria-expanded={menuOpen}
        aria-label="Aktionen"
        onClick={() => setMenuOpen((v) => !v)}
        data-testid="task-workspace-overflow"
      >
        <MoreHorizontal className="h-4 w-4" />
      </button>
      {menuOpen ? (
        <div className="absolute right-0 top-full z-20 mt-1 w-56 max-w-[80vw] rounded-xl border border-[var(--border)] bg-[var(--surface)] p-2 shadow-lg">
          {showComplete ? (
            <button
              type="button"
              className="block min-h-11 w-full rounded-lg px-2 py-1.5 text-left text-sm hover:bg-[var(--surface-2)]"
              disabled={pending}
              onClick={() =>
                runAction(() => {
                  const fd = new FormData();
                  fd.set("taskId", task.id);
                  return completeAufgabeAction(fd);
                })
              }
            >
              Aufgabe abschließen
            </button>
          ) : null}
          {showCancel ? (
            <button
              type="button"
              className="block min-h-11 w-full rounded-lg px-2 py-1.5 text-left text-sm hover:bg-[var(--surface-2)]"
              disabled={pending}
              onClick={() =>
                runAction(() => {
                  const fd = new FormData();
                  fd.set("taskId", task.id);
                  return cancelAufgabeAction(fd);
                })
              }
            >
              Abbrechen
            </button>
          ) : null}
          {showDeletionSection ? (
            <div
              className={cn(
                (showComplete || showCancel) && "my-1 border-t border-[var(--border)]/70 pt-1",
              )}
            >
              {showDelete ? (
                <TaskDeleteControl
                  taskId={task.id}
                  taskTitle={task.title}
                  canDelete
                  hasSubtasks={subtasks.length > 0}
                  backHref={backHref}
                />
              ) : null}
              {showDeleteGapHint ? (
                <p
                  className="rounded-md px-2 py-1.5 text-xs leading-snug text-[var(--muted)]"
                  data-testid="task-delete-permission-gap-hint"
                >
                  {CD_TASK_WORKSPACE_COPY.deleteTaskPermissionGapHint}
                </p>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  ) : null;

  const mainColumn = (
    <div className="min-w-0 space-y-5">
      <SceClubDevelopmentSectionShell title="Beschreibung" testId="task-workspace-description-section">
        <InlineDescription task={task} canEdit={capabilities.canEditDescription} />
      </SceClubDevelopmentSectionShell>

      {!task.parentTaskId && !subtasks.length ? (
        <section data-testid="task-workspace-subtasks-section" className="flex flex-wrap items-center justify-between gap-x-3 rounded-2xl border border-[var(--border)] px-4 py-3">
          <h2 className="text-base font-semibold">Teilaufgaben <span className="ml-2 text-sm font-normal">0</span></h2>
          <SubtaskCreateInline parentTaskId={task.id} canCreate={capabilities.canCreateSubtask} />
        </section>
      ) : !task.parentTaskId ? (
        <SceClubDevelopmentSectionShell
          title="Teilaufgaben"
          testId="task-workspace-subtasks-section"
          headerAside={
            progress.totalCount > 0 ? (
              <span className="text-xs text-[var(--muted)]" data-testid="task-workspace-progress">
                {progress.label}
              </span>
            ) : null
          }
        >
        <section aria-labelledby="task-subtasks-heading">
          <h2 id="task-subtasks-heading" className="sr-only">
            Teilaufgaben
          </h2>
          {progress.totalCount > 0 ? (
            <div
              className="mb-2 h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-2)]"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={progress.percent}
              data-testid="task-workspace-progress-bar"
            >
              <div
                className="h-full rounded-full bg-[var(--sce-primary)] transition-[width]"
                style={{ width: `${Math.min(100, progress.percent)}%` }}
              />
            </div>
          ) : null}
          {openSubtaskCount > 0 || nextSubtaskDueAt ? (
            <p className="mb-2 text-xs text-[var(--muted)]" data-testid="task-workspace-subtask-summary">
              {openSubtaskCount > 0
                ? `${openSubtaskCount} offene Teilaufgabe${openSubtaskCount === 1 ? "" : "n"}`
                : null}
              {openSubtaskCount > 0 && nextSubtaskDueAt ? " · " : null}
              {nextSubtaskDueAt
                ? `Nächste Frist: ${presentTaskDeadline({
                    dueAt: nextSubtaskDueAt,
                    status: "OPEN",
                    locale,
                    timeZone,
                  }).label}`
                : null}
            </p>
          ) : null}
          {subtasks.length > 0 ? (
            <ul className="divide-y divide-[var(--border)]/60 rounded-lg border border-[var(--border)]">
              {subtasks.map((sub) => {
                const subDeadline = presentTaskDeadline({
                  dueAt: sub.dueAt,
                  status: sub.status,
                  locale,
                  timeZone,
                });
                return (
                  <li key={sub.id} className="flex flex-wrap items-center gap-2 px-3 py-2.5">
                    <button
                      type="button"
                      className="min-w-0 flex-1 text-left text-sm font-medium text-[var(--foreground)] hover:text-[var(--sce-primary)]"
                      onClick={() => navigateToTask(sub.id)}
                      data-testid={`task-workspace-subtask-${sub.id}`}
                    >
                      {sub.title}
                    </button>
                    <span data-sce-status-tone={sceStatusTone(taskStatusPresentation(sub.status).label)} className={taskStatusBadgeClass(sub.status)}>
                      {taskStatusPresentation(sub.status).label}
                    </span>
                    <AssigneeAvatars assignees={sub.assignees} />
                    <span className="text-xs text-[var(--muted)]">{subDeadline.label || "—"}</span>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-sm text-[var(--muted)]">Noch keine Teilaufgaben.</p>
          )}
          <SubtaskCreateInline parentTaskId={task.id} canCreate={capabilities.canCreateSubtask} />
        </section>
        </SceClubDevelopmentSectionShell>
      ) : null}

      <SceClubDevelopmentSectionShell title="Verknüpfungen">
      <div className="divide-y divide-[var(--border)]">
      <TaskContextSection
        taskId={task.id}
        context={context}
        contextType={task.contextType}
        goalTaskCount={bundle.goalTaskCount}
        canEdit={capabilities.canEditContext}
      />

      <TaskWorkspaceAssociationsSection associations={associations} />

      </div>
      </SceClubDevelopmentSectionShell>

      <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
        <TaskDocumentReferencesSection
          taskId={task.id}
          references={documentReferences}
          canLink={capabilities.canLinkDocuments}
        />
      </div>

      <div>
        {bundle.events && <ArchiveHistory kind="Task" id={task.id} locked={task.status === "DONE"} ancestorLocked={bundle.ancestorLocked} allowed={!!bundle.mayReopen} entries={bundle.events}/>}
        <TaskActivitySection
          followControl={bundle.ancestorLocked || (bundle.events && task.status === "DONE") ? <></> : <TaskFollowControl taskId={task.id} initialState={follow} />}
          taskId={task.id}
          currentUserId={currentUserId}
          canCollaborate={capabilities.canCollaborate}
          locale={locale}
          timeZone={timeZone}
        />
      </div>
    </div>
  );

  const sidebarColumn = (
    <aside id={isPage ? "record-summary" : undefined} tabIndex={-1} className="scroll-mt-24 min-w-0 space-y-4 lg:border-l lg:border-[var(--border)]/60 lg:pl-5"
      data-testid="task-workspace-summary-aside"
    >
      <SceClubDevelopmentSectionShell title="Zusammenfassung" testId="task-workspace-summary-section">
      <dl className="space-y-3">
      <PropertyRow label="Status">
        {capabilities.canEditStatus && vereinsentwicklungStatusSurface ? (
          <VereinsentwicklungTaskStatusControl
            taskId={task.id}
            status={task.status}
            canEdit
            disabled={pending}
            className="w-full"
            onUpdated={() => router.refresh()}
            onError={(message) => setActionError(message)}
          />
        ) : capabilities.canEditStatus ? (
          <select
            className="fca-input w-full text-sm"
            data-sce-status-tone={sceStatusTone(task.status)} value={task.status}
            disabled={pending}
            onChange={(e) =>
              runAction(() => {
                const fd = new FormData();
                fd.set("taskId", task.id);
                fd.set("status", e.target.value);
                return updateAufgabeStatusAction(fd);
              })
            }
            data-testid="task-workspace-status"
          >
            {(["OPEN", "IN_PROGRESS", "WAITING", "DONE", "CANCELLED"] as TaskStatus[]).map((s) => (
              <option key={s} value={s}>
                {taskStatusPresentation(s).label}
              </option>
            ))}
          </select>
        ) : (
          vereinsentwicklungStatusSurface ? (
            <VereinsentwicklungTaskStatusControl
              taskId={task.id}
              status={task.status}
              canEdit={false}
            />
          ) : (
            <span data-sce-status-tone={sceStatusTone(task.status)} className={taskStatusBadgeClass(task.status)}>
              <TaskStatusLabel status={task.status} />
            </span>
          )
        )}
      </PropertyRow>

      <PropertyRow label="Verantwortlich">
        <AssigneeEditor
          key={task.assignees
            .map((a) => a.userId)
            .slice()
            .sort()
            .join(",")}
          task={task}
          canAssign={capabilities.canAssign}
          pending={pending}
          onAssign={(userIds) =>
            runAction(() => {
              const fd = new FormData();
              fd.set("taskId", task.id);
              fd.set("assigneeUserIds", userIds.join(","));
              return assignAufgabeAction(fd);
            })
          }
        />
      </PropertyRow>

      <PropertyRow label="Priorität">
        {capabilities.canEditPriority ? (
          <div data-testid="task-workspace-priority"><PriorityMenu
            value={task.priority}
            disabled={pending}
            onChange={(next) =>
              runAction(() => {
                const fd = new FormData();
                fd.set("taskId", task.id);
                fd.set("priority", next);
                return updateAufgabePriorityAction(fd);
              })
            }
          /></div>
        ) : (
          <TaskPriorityIconLabel priority={task.priority} />
        )}
      </PropertyRow>

      <PropertyRow label={CD_TASK_WORKSPACE_COPY.dueAt}>
        {capabilities.canEditDueAt ? (
          <TaskDeadlineReminderEditor
            showReminders={false}
            task={task}
            timeZone={timeZone}
            disabled={pending}
            onError={(message) => setActionError(message)}
            onUpdated={() => router.refresh()}
          />
        ) : (
          <span
            className={cn(
              "text-sm tabular-nums",
              deadline.emphasis === "urgent" && "font-medium text-[var(--sce-color-status-warning)]",
              deadline.emphasis === "attention" && "text-[var(--sce-color-status-warning)]",
            )}
          >
            {deadline.label || "Kein Termin"}
          </span>
        )}
      </PropertyRow>

      {seriesRecurrenceLabel ? (
        <PropertyRow label="Wiederkehrende Aufgabe">
          {canOpenSeriesWorkspace && seriesId ? (
            <Link
              href={taskSeriesHref(seriesId)}
              className="inline-flex items-center gap-1.5 text-sm text-[var(--sce-primary)] hover:underline"
              data-testid="task-workspace-series-link"
            >
              <Repeat2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              {seriesTitle ?? seriesRecurrenceLabel}
            </Link>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-sm text-[var(--text-2)]">
              <Repeat2 className="h-3.5 w-3.5 text-[var(--muted)]" aria-hidden="true" />
              {seriesTitle ?? seriesRecurrenceLabel}
            </span>
          )}
          {seriesTitle ? (
            <p className="mt-0.5 text-xs text-[var(--muted)]">{seriesRecurrenceLabel}</p>
          ) : null}
        </PropertyRow>
      ) : null}

      </dl>

      <TaskOrgVisibilityEditor
        task={task}
        orgUnitOptions={orgUnitOptions}
        orgUnitDisplayLabel={orgUnitDisplayLabel}
        accessGrants={accessGrants}
        canEdit={capabilities.canEditOrgVisibility}
      />

      <details className="rounded-md border border-[var(--border)]/70 px-3 py-2" data-testid="task-workspace-system-meta">
        <summary className="cursor-pointer text-[0.6875rem] font-semibold uppercase tracking-wide text-[var(--muted)]">
          System &amp; Verlauf
        </summary>
        <div className="mt-3 space-y-3">
          <PropertyRow label="Erstellt von">
            <span className="text-sm text-[var(--text-2)]">
              {creator?.displayName ?? TASK_CREATOR_UNAVAILABLE_LABEL}
            </span>
          </PropertyRow>
          <PropertyRow label="Erstellt am">
            <span className="text-xs text-[var(--muted)]">
              {new Date(task.createdAt).toLocaleString(locale, { timeZone })}
            </span>
          </PropertyRow>
          <PropertyRow label="Aktualisiert">
            <span className="text-xs text-[var(--muted)]">
              {new Date(task.updatedAt).toLocaleString(locale, { timeZone })}
            </span>
          </PropertyRow>
        </div>
      </details>

      {capabilities.readOnly ? (
        <p className="rounded-md border border-[var(--border)] bg-[var(--surface-2)]/40 px-2 py-1.5 text-xs text-[var(--muted)]">
          Nur-Lese-Zugriff — Änderungen sind nicht erlaubt.
        </p>
      ) : null}
      </SceClubDevelopmentSectionShell>
    </aside>
  );

  const bodyGrid = (
    <div
      className={cn(
        "grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(16rem,20rem)]",
        isModal && cn(SCE_DIALOG_BODY, "min-h-0 flex-1 overflow-y-auto overscroll-contain"),
      )}
      data-task-workspace-scroll-body={isModal ? "true" : undefined}
      data-task-workspace-page-body={isPage ? "true" : undefined}
    >
      {mainColumn}
      {sidebarColumn}
    </div>
  );

  if (isPage) {
    return (
      <PageShell fullWidth>
        <DetailPagePattern
          eyebrow={<DevelopmentTicket kind="Aufgabe" reference={task.publicReference} testId="task-workspace-public-reference"/>}
          title={task.title}
          heading={capabilities.canEditTitle ? <InlineTitle key={task.id} task={task} canEdit page /> : undefined}
          summary={parentTask ? (
                <p className="text-sm text-[var(--muted)]">
                  Übergeordnete Aufgabe:{" "}
                  <button
                    type="button"
                    className="text-[var(--sce-primary)] hover:underline"
                    onClick={() => navigateToTask(parentTask.id)}
                  >
                    {parentTask.title}
                  </button>
                </p>
              ) : null}
          breadcrumbs={
            vereinsentwicklungStatusSurface && !returnContextLabel
              ? [
                  { label: "Vereinsleitung", href: "/vereinsleitung" },
                  { label: "Vereinsentwicklung", href: backHref },
                  { label: "Aufgabe" },
                ]
              : backHref === "/dashboard"
              ? [{ label: "Dashboard", href: backHref }, { label: "Aufgabe" }]
              : returnContextLabel
              ? [
                  { label: "Dashboard", href: "/dashboard" },
                  { label: returnContextLabel, href: backHref },
                  { label: "Aufgabe" },
                ]
              : [
                  { label: "Dashboard", href: "/dashboard" },
                  { label: "Aufgaben", href: "/dashboard/aufgaben" },
                  { label: "Aufgabe" },
                ]
          }
          headerActions={
            <div className="flex items-center gap-2">
              <Link
                href={backHref}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2 text-sm text-[var(--text-2)] hover:bg-[var(--surface-2)]"
                data-testid="task-workspace-back"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                {returnContextLabel ?? "Zurück zur Übersicht"}
              </Link>
              {overflowMenu}
            </div>
          }
        >
          <div data-testid="task-workspace" data-task-workspace-presentation="page">
            {actionError ? (
              <p role="alert" className="mb-4 rounded-md border border-[var(--sce-danger-border)] bg-[var(--sce-danger-light)] px-3 py-2 text-sm text-[var(--sce-color-status-error)]">
                {actionError}
              </p>
            ) : null}
            {bodyGrid}
          </div>
        </DetailPagePattern>
      </PageShell>
    );
  }

  return (
    <div
      className={cn(
        "flex min-h-0 flex-1 flex-col overflow-hidden",
        isModal && "max-h-full",
      )}
      data-testid="task-workspace"
      data-task-workspace-presentation={presentation}
    >
      <header
        className={cn(
          SCE_DIALOG_HEADER,
          "relative z-10 grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 bg-[var(--surface-2)] px-4 py-3 sm:flex sm:gap-4 sm:px-6",
        )}
        data-task-workspace-header="true"
      >
        <div className="contents sm:flex sm:min-w-0 sm:flex-1 sm:items-center sm:gap-3">
          <Link
            href={backHref}
            className="inline-flex size-10 shrink-0 items-center justify-center rounded-full border border-transparent text-[var(--text-2)] hover:border-[var(--border)] hover:bg-[var(--surface-2)]"
            aria-label={returnContextLabel ?? "Zurück zur Übersicht"}
            onClick={(e) => {
              if (presentation === "modal" && onClose) {
                e.preventDefault();
                onClose();
              }
            }}
            data-testid="task-workspace-back"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div className="col-span-full row-start-2 min-w-0 flex-1 [overflow-wrap:anywhere]">
            {parentTask ? (
              <p className="truncate text-xs text-[var(--muted)]">
                Übergeordnete Aufgabe:{" "}
                <button
                  type="button"
                  className="text-[var(--sce-primary)] hover:underline"
                  onClick={() => navigateToTask(parentTask.id)}
                >
                  {parentTask.title}
                </button>
              </p>
            ) : null}
            <InlineTitle key={task.id} task={task} canEdit={capabilities.canEditTitle} />
          </div>
          <div className="min-w-0 justify-self-start">{headerStatus}</div>
        </div>
        <div className="col-start-3 row-start-1 flex items-center gap-1">
          {presentation === "modal" ? (
            <button
              type="button"
              className="inline-flex size-10 items-center justify-center rounded-full text-[var(--muted)] hover:bg-[var(--surface-2)]"
              aria-label="Schliessen"
              onClick={handleClose}
            >
              <X className="h-4 w-4" />
            </button>
          ) : null}
          {overflowMenu}
        </div>
      </header>

      {actionError ? (
        <p role="alert" className="border-b border-[var(--sce-danger-border)] bg-[var(--sce-danger-light)] px-6 py-2 text-sm text-[var(--sce-color-status-error)]">
          {actionError}
        </p>
      ) : null}

      {bodyGrid}
    </div>
  );
}

function PropertyRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1">
      <p className="text-[0.6875rem] font-semibold uppercase tracking-wide text-[var(--muted)]">
        {label}
      </p>
      {children}
    </div>
  );
}

export function TaskWorkspaceModal({
  bundle,
  assigneeOptions,
  orgUnitOptions,
  orgUnitDisplayLabel,
  locale,
  timeZone,
  backHref,
  returnContextLabel,
  currentUserId,
  onClose,
}: TaskWorkspaceViewProps & { onClose: () => void }) {
  const panelRef = useRef<HTMLDivElement>(null);
  useSceModalDialog({ open: true, onClose, panelRef });

  return (
    <SceModalOverlay open onBackdropClick={onClose} testId="task-workspace-modal">
      <div
        ref={panelRef}
        className={cn(SCE_DIALOG_WORKSPACE_PANEL, "flex min-h-0 w-full max-h-[var(--sce-dialog-max-height)]")}
        role="dialog"
        aria-modal="true"
        aria-label={bundle.task.title}
        data-task-workspace-modal-shell="true"
      >
        <TaskWorkspacePanel
          bundle={bundle}
          assigneeOptions={assigneeOptions}
          orgUnitOptions={orgUnitOptions}
          orgUnitDisplayLabel={orgUnitDisplayLabel}
          locale={locale}
          timeZone={timeZone}
          backHref={backHref}
          returnContextLabel={returnContextLabel}
          currentUserId={currentUserId}
          presentation="modal"
          onClose={onClose}
        />
      </div>
    </SceModalOverlay>
  );
}
