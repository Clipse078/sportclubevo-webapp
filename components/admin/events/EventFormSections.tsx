import type { ReactNode } from "react";
import { ClipboardCheck } from "lucide-react";

export function EventReviewNotice({ children }: { children: ReactNode }) {
  return (
    <aside className="flex min-w-0 items-start gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface-2)] p-4">
      <ClipboardCheck aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-[var(--sce-primary)]" />
      <div className="min-w-0">
        <h2 className="font-semibold text-[var(--foreground)]">Prüfung und Freigabe</h2>
        <p className="mt-1 text-sm leading-relaxed text-[var(--text-2)]">{children}</p>
      </div>
    </aside>
  );
}

export function EventVisibilityFields({ children }: { children: ReactNode }) {
  return (
    <fieldset className="min-w-0">
      <legend className="mb-3 font-semibold text-[var(--foreground)]">Sichtbarkeit nach Freigabe</legend>
      <div className="grid min-w-0 gap-3 sm:grid-cols-2 xl:grid-cols-3 [&>div]:min-w-0 [&_label]:min-w-0 [&_button]:shrink-0">
        {children}
      </div>
    </fieldset>
  );
}

export function EventFormActions({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-col gap-3 border-t border-[var(--border)] pt-4 sm:flex-row sm:flex-wrap [&>button]:h-auto [&>button]:min-h-11 [&>button]:whitespace-normal [&>button]:py-2">
      {children}
    </div>
  );
}
