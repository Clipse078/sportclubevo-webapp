"use client";

import { lazy, Suspense, useEffect, useMemo, useState } from "react";

// Keep TipTap out of the unopened task/requirement composer route payload.
const TaskDescriptionEditor = lazy(() => import("./TaskDescriptionEditor"));
import {
  documentFromStoredTaskDescription,
  serializeTaskDescriptionForStorage,
  type TaskDescriptionDocument,
} from "@/lib/tasks/task-description";

type Props = {
  name?: string;
  initialStored?: string | null;
  label?: string;
  optional?: boolean;
  disabled?: boolean;
  inputId?: string;
  compact?: boolean;
  /** Sync serialized storage value to parent forms that submit via client state. */
  onSerializedChange?: (serialized: string) => void;
  placeholder?: string;
  enableMentions?: boolean;
  /** Lazy client-only surfaces can defer TipTap initialization until commit. */
  deferEditorMount?: boolean;
  mentionScope?: "tenant" | "task";
  mentionTaskId?: string | null;
};

export default function TaskDescriptionFormField({
  name = "description",
  initialStored = null,
  label = "Beschreibung",
  optional = false,
  disabled = false,
  inputId = "task-description",
  compact = false,
  onSerializedChange,
  placeholder = "Aufgabe beschreiben …",
  enableMentions = false,
  deferEditorMount = false,
  mentionScope = "tenant",
  mentionTaskId = null,
}: Props) {
  const [document, setDocument] = useState<TaskDescriptionDocument>(() =>
    documentFromStoredTaskDescription(initialStored),
  );

  const serialized = useMemo(
    () => serializeTaskDescriptionForStorage(document) ?? "",
    [document],
  );

  useEffect(() => {
    onSerializedChange?.(serialized);
  }, [onSerializedChange, serialized]);

  return (
    <div className="block space-y-1">
      <span className="text-xs font-medium text-[var(--text-2)]">
        {label}
        {optional ? " (optional)" : ""}
      </span>
      <Suspense fallback={
        <div role="status" className={`rounded-lg border border-[var(--border)] px-3 py-2 text-sm text-[var(--text-2)] ${compact ? "min-h-[7rem]" : "min-h-[12.5rem]"}`}>
          Beschreibung wird geladen …
        </div>
      }>
        <TaskDescriptionEditor
          value={document}
          onChange={setDocument}
          disabled={disabled}
          inputId={inputId}
          placeholder={placeholder}
          enableMentions={enableMentions}
          deferEditorMount={deferEditorMount}
          mentionScope={mentionScope}
          mentionTaskId={mentionTaskId}
          minHeightClassName={compact ? "min-h-[7rem]" : "min-h-[12.5rem]"}
        />
      </Suspense>
      <input type="hidden" name={name} value={serialized} data-testid="task-description-serialized" />
    </div>
  );
}
