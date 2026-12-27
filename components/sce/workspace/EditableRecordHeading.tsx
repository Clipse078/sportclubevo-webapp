"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Pencil } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/cn";

const recordHeadingClass = "sce-type-page-title min-w-0 break-words [overflow-wrap:anywhere]";

type Props = {
  title: string;
  storedTitle?: string | null;
  label: string;
  maxLength: number;
  onSave: (before: string | null, title: string) => Promise<string>;
  className?: string;
  testId?: string;
};

export function EditableRecordHeading({
  title, storedTitle = title, label, maxLength, onSave, className = recordHeadingClass, testId,
}: Props) {
  const router = useRouter();
  const trigger = useRef<HTMLButtonElement>(null);
  const baseline = useRef(storedTitle);
  const [saved, setSaved] = useState({ title, storedTitle });
  const [draft, setDraft] = useState(title);
  const [editing, setEditing] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const submitting = useRef(false);

  useEffect(() => setSaved({ title, storedTitle }), [title, storedTitle]);

  function close() {
    setEditing(false);
    setError("");
    requestAnimationFrame(() => trigger.current?.focus());
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next = draft.trim();
    if (submitting.current || !next || next === baseline.current) return;
    submitting.current = true;
    setPending(true);
    setError("");
    try {
      const confirmed = await onSave(baseline.current, next);
      setSaved({ title: confirmed, storedTitle: confirmed });
      close();
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Titel konnte nicht gespeichert werden.");
    } finally {
      submitting.current = false;
      setPending(false);
    }
  }

  if (!editing) {
    return (
      <h1 className={className} aria-label={saved.title}>
        <button ref={trigger} type="button" data-testid={testId} aria-label={`${saved.title} · ${label} bearbeiten`}
          className="inline-flex min-h-11 max-w-full items-center gap-2 rounded-lg text-left hover:bg-[var(--surface-2)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sce-color-focus)]"
          onClick={() => {
            baseline.current = saved.storedTitle;
            setDraft(saved.title);
            setEditing(true);
          }}
        >
          <span className="min-w-0 [overflow-wrap:anywhere]">{saved.title}</span>
          <Pencil className="size-4 shrink-0 text-[var(--sce-color-accent-primary)]" aria-hidden="true" />
        </button>
      </h1>
    );
  }

  return (
    <div className="w-full min-w-0">
      <h1 className="sr-only">{saved.title}</h1>
      <form onSubmit={save} className="grid min-w-0 gap-2" aria-busy={pending}
        onKeyDown={(event) => {
          if (event.key === "Escape" && !submitting.current) {
            event.preventDefault();
            event.stopPropagation();
            close();
          }
        }}
      >
        <input autoFocus required maxLength={maxLength} disabled={pending} value={draft}
          className={cn("min-h-11 min-w-0 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-base font-semibold",
            "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sce-color-focus)]")}
          aria-label={label} data-testid={testId ? testId + "-input" : undefined}
          onChange={(event) => setDraft(event.target.value)}
        />
        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit" className="min-h-11" loading={pending}
            disabled={!draft.trim() || draft.trim() === baseline.current}>Speichern</Button>
          <Button type="button" variant="secondary" className="min-h-11" disabled={pending} onClick={close}>Abbrechen</Button>
        </div>
        {error && <p className="text-sm text-[var(--sce-color-status-error)]" role="alert">{error}</p>}
      </form>
    </div>
  );
}
