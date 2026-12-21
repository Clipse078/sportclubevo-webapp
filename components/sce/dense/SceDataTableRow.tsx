"use client";

import type { KeyboardEvent, ReactNode } from "react";
import { cn } from "@/lib/cn";
import { SCE_DENSE_DATA_TABLE_ROW_CLASS } from "@/lib/design-system/sce-dense-ui-micro-ux";

/** Keep button presses, links and portalled menu clicks independent of the parent row. */
export function isRowAction(row: HTMLElement, target: EventTarget) {
  if (!(target instanceof Element) || !row.contains(target)) return true;
  return Boolean(target.closest(
    "a,button,select,input,textarea,label,[role=button],[role=link],[data-sce-row-action]",
  ));
}

export type SceDataTableRowProps = {
  children: ReactNode;
  className?: string;
  /** Row-level activation — only when the table row itself is the primary navigation target. */
  onClick?: () => void;
};

/**
 * Client row primitive — optional row activation handlers must not be defined in Server Components.
 */
export function SceDataTableRow({ children, className, onClick }: SceDataTableRowProps) {
  const interactive = Boolean(onClick);

  function onKeyDown(event: KeyboardEvent<HTMLTableRowElement>) {
    if (!onClick || event.target !== event.currentTarget) return;
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      onClick?.();
    }
  }

  return (
    <tr
      data-sce-data-table-row="true"
      className={cn(SCE_DENSE_DATA_TABLE_ROW_CLASS, interactive && "cursor-pointer focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--sce-primary)]", className)}
      onClick={
        interactive
          ? (event) => {
              if (isRowAction(event.currentTarget, event.target)) return;
              onClick?.();
            }
          : undefined
      }
      onKeyDown={interactive ? onKeyDown : undefined}
      tabIndex={interactive ? 0 : undefined}
    >
      {children}
    </tr>
  );
}
