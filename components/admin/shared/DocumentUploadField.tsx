"use client";

import { UploadCloud } from "lucide-react";
import { useEffect, useId, useRef, useState, type ReactNode, type Ref } from "react";

export function formatAttachmentSize(size: number | null): string {
  if (size === null || !Number.isFinite(size) || size < 0) return "Grösse unbekannt";
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${Math.round(size / 1024)} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

type Props = {
  label?: string;
  hint: string;
  action?: string;
  maxFiles?: number;
  total?: string;
  count?: number;
  bytes?: number;
  disabled?: boolean;
  buttonRef?: Ref<HTMLButtonElement>;
  testId?: string;
  onBrowse?: () => void;
  children?: ReactNode;
};

// With onBrowse the owning panel handles drops and its own file input.
// Otherwise keep the original native input for form validation and FormData.
export function DocumentUploadField({
  label = "Anhänge", hint, action = "Datei hinzufügen", maxFiles = 1,
  total, count, bytes, disabled, buttonRef, testId, onBrowse, children,
}: Props) {
  const root = useRef<HTMLDivElement>(null);
  const description = useId();
  const [dragging, setDragging] = useState(false);
  const [selection, setSelection] = useState<File[]>([]);
  const [error, setError] = useState("");
  const size = bytes ?? selection.reduce((sum, file) => sum + file.size, 0);

  useEffect(() => {
    const form = root.current?.closest("form");
    function reset() {
      setSelection([]);
      setError("");
    }
    form?.addEventListener("reset", reset);
    return () => form?.removeEventListener("reset", reset);
  }, []);

  function input() {
    return root.current?.querySelector<HTMLInputElement>('input[type="file"]');
  }

  return (
    <div ref={root} className="w-full min-w-0" data-document-upload=""
      onChangeCapture={event => {
        const target = event.target;
        if (target instanceof HTMLInputElement && target.type === "file") {
          setError("");
          if (count === undefined) setSelection(Array.from(target.files ?? []));
        }
      }}
      onDragOver={onBrowse ? undefined : event => {
        event.preventDefault();
        event.stopPropagation();
        if (!input()?.matches(":disabled") && event.dataTransfer.types.includes("Files")) setDragging(true);
      }}
      onDragLeave={onBrowse ? undefined : event => {
        if (!(event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget))) setDragging(false);
      }}
      onDrop={onBrowse ? undefined : event => {
        event.preventDefault();
        event.stopPropagation();
        setDragging(false);
        const field = input();
        const files = event.dataTransfer.files;
        if (!field || disabled || field.matches(":disabled") || !files.length) return;
        if (!field.multiple && files.length !== 1) {
          setError("Bitte genau eine Datei auswählen.");
          return;
        }
        const transfer = new DataTransfer();
        for (const file of Array.from(files)) transfer.items.add(file);
        field.files = transfer.files;
        field.dispatchEvent(new Event("change", { bubbles: true }));
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <span className="text-xs font-semibold text-[var(--text-2)]">{label}</span>
        <span aria-live="polite" className="text-[0.7rem] text-[var(--muted)]">
          {count ?? selection.length}{maxFiles > 0 && "/" + maxFiles} · {formatAttachmentSize(size)}{total && " von " + total}
        </span>
      </div>
      <button type="button" disabled={disabled} ref={buttonRef} data-testid={testId}
        onClick={onBrowse ?? (() => input()?.click())}
        aria-label={action} aria-describedby={description}
        className={`mt-2 flex min-h-20 w-full cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-[var(--border)] px-3 py-3 text-xs hover:bg-[var(--surface-2)] disabled:cursor-not-allowed disabled:opacity-60 focus-visible:ring-2 focus-visible:ring-[var(--sce-primary)] ${dragging ? "bg-[var(--surface-2)] ring-2 ring-[var(--sce-primary)]" : ""}`}
      >
        <span className="flex items-center gap-2 font-semibold text-[var(--foreground)]">
          <UploadCloud className="h-4 w-4 text-[var(--sce-accent,currentColor)]" aria-hidden />
          {action}
        </span>
        <span id={description} className="text-[var(--text-2)]">{hint}</span>
      </button>
      <div className="sr-only">{children}</div>
      {selection.map(file => <p key={file.name} className="mt-1 text-xs [overflow-wrap:anywhere]">{file.name}</p>)}
      {error && <p role="alert" className="mt-1 text-xs text-[var(--sce-danger)]">{error}</p>}
    </div>
  );
}
