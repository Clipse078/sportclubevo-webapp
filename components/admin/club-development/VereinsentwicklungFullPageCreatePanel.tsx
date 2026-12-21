"use client";

import type { ReactNode } from "react";
import { ChevronDown } from "lucide-react";

type Props = {
  panelTitle: string;
  children: ReactNode;
  footer?: ReactNode;
  error?: string | null;
  originContext?: ReactNode;
  panelDomId: string;
  cardTestId: string;
  formTestId?: string;
};

/**
 * Matches Aufgaben full-create panel chrome (always expanded on dedicated create routes).
 */
export default function VereinsentwicklungFullPageCreatePanel({
  panelTitle,
  children,
  footer,
  error,
  originContext,
  panelDomId,
  cardTestId,
  formTestId,
}: Props) {
  return (
    <div
      className="min-w-0 rounded-2xl border border-[var(--border)] bg-[var(--surface)] [overflow-wrap:anywhere]"
      data-testid={cardTestId}
      data-expanded="true"
    >
      <div className="flex items-center gap-2 border-b rounded-t-2xl border-[var(--border)] bg-[var(--surface-2)] px-4 py-3">
        <div className="flex min-w-0 flex-1 items-center gap-2 text-left">
          <ChevronDown className="h-4 w-4 shrink-0 rotate-180 text-[var(--muted)]" aria-hidden />
          <span className="text-sm font-semibold text-[var(--foreground)]">
            {panelTitle}
          </span>
        </div>
      </div>

      <div id={panelDomId} className="p-4">
        {error ? (
          <p
            className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium leading-6 text-red-950"
            role="alert"
            data-testid="vereinsentwicklung-create-error"
          >
            {error}
          </p>
        ) : null}

        {originContext ? <div className="mb-4">{originContext}</div> : null}

        <div data-testid={formTestId}>{children}</div>

        {footer ? <div className="mt-5 flex flex-wrap justify-end gap-2 border-t border-[var(--border)] pt-4">{footer}</div> : null}
      </div>
    </div>
  );
}