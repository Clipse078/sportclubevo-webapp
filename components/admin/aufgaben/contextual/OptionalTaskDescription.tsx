"use client";

import { Plus } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type TaskDescriptionFormField from "../TaskDescriptionFormField";

// Blank contextual tasks only. Existing drafts and edit forms have their own editor.
export default function OptionalTaskDescription({
  inputId, pending,
}: { inputId: string; pending: boolean }) {
  const [Field, setField] = useState<typeof TaskDescriptionFormField | null>(null);
  const [state, setState] = useState<"idle" | "loading" | "failed">("idle");
  const container = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = container.current;
    if (Field && root && document.activeElement === root) {
      root.querySelector<HTMLElement>('[contenteditable="true"]')?.focus();
    }
  }, [Field]);

  async function open() {
    container.current?.focus({ preventScroll: true });
    setState("loading");
    try {
      const { default: Editor } = await import("../TaskDescriptionFormField");
      setField(() => Editor);
    } catch {
      setState("failed");
    }
  }

  return (
    <div ref={container} tabIndex={-1}>
      {Field ? (
        <Field optional inputId={inputId} disabled={pending} />
      ) : (
        <>
          <input type="hidden" name="description" value="" />
          {state === "failed" && (
            <p role="alert" className="text-sm">Beschreibung konnte nicht geladen werden. Bitte erneut versuchen.</p>
          )}
          <button type="button" onClick={open} disabled={pending || state === "loading"}
            className="inline-flex min-h-11 items-center gap-2 rounded-lg px-2 text-sm font-medium text-[var(--sce-primary)] hover:bg-[var(--surface-2)]">
            <Plus size={16} aria-hidden />
            <span aria-live="polite">{state === "loading" ? "Beschreibung wird geladen …" : "Beschreibung hinzufügen"}</span>
          </button>
        </>
      )}
    </div>
  );
}
