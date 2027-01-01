"use client";

/**
 * WORKSPACE-03 — portal-based context menu (escapes overflow-hidden panes).
 */

import { type ReactNode, useCallback, useEffect, useRef } from "react";
import {
  FloatingPortal,
  FloatingFocusManager,
  autoUpdate,
  flip,
  offset,
  shift,
  useDismiss,
  useFloating,
  useInteractions,
  useRole,
} from "@floating-ui/react";

type WorkspaceFloatingContextMenuProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  anchorRef: React.RefObject<HTMLElement | null>;
  ariaLabel: string;
  children: ReactNode;
  className?: string;
  presentation?: "menu" | "dialog";
};

export function WorkspaceFloatingContextMenu({
  open,
  onOpenChange,
  anchorRef,
  ariaLabel,
  children,
  className = "",
  presentation = "menu",
}: WorkspaceFloatingContextMenuProps) {
  const { refs, floatingStyles, context } = useFloating({
    open,
    onOpenChange,
    placement: "bottom-end",
    whileElementsMounted: open ? autoUpdate : undefined,
    middleware: [
      offset(4),
      flip({
        padding: 8,
        fallbackPlacements: ["top-end", "bottom-start", "top-start"],
      }),
      shift({ padding: 8 }),
    ],
  });

  useEffect(() => {
    refs.setReference(anchorRef.current);
  }, [anchorRef, refs, open]);

  const focusedDialogs = useRef(new WeakSet<HTMLDivElement>());
  const setFloatingRef = useCallback(
    (node: HTMLDivElement | null) => {
      // A portal leaves the themed workspace DOM. Preserve the anchor’s theme
      // rather than inheriting the unrelated document root or another workspace.
      if (node) {
        const theme = anchorRef.current?.closest("[data-sce-theme]")?.getAttribute("data-sce-theme");
        if (theme) node.setAttribute("data-sce-theme", theme);
        else node.removeAttribute("data-sce-theme");
      }
      refs.setFloating(node);
      // FloatingFocusManager's deferred initial focus can run a frame after
      // the visible dialog receives keyboard focus. Focus once on attachment,
      // then never steal focus on positioning, theme or preference rerenders.
      if (node && presentation === "dialog" && !focusedDialogs.current.has(node)) {
        focusedDialogs.current.add(node);
        if (!node.contains(node.ownerDocument.activeElement)) {
          node.querySelector<HTMLElement>("button:not([disabled]), input:not([disabled]):not([type=hidden]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex='0']")?.focus({preventScroll:true});
        }
      }
    },
    [anchorRef, refs, presentation],
  );

  const dismiss = useDismiss(context, { outsidePressEvent: "pointerdown" });
  const role = useRole(context, { role: presentation });
  const { getFloatingProps } = useInteractions([dismiss, role]);

  if (!open) return null;

  const content = (
      <div
        ref={setFloatingRef}
        style={floatingStyles}
        role={presentation}
        aria-label={ariaLabel}
        className={`z-[80] w-56 overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)] py-1 shadow-lg ${className}`}
        {...getFloatingProps()}
      >
        {children}
      </div>
  );
  return <FloatingPortal>{presentation === "dialog" ? <FloatingFocusManager context={context} modal={false} initialFocus={-1} returnFocus={anchorRef}>{content}</FloatingFocusManager> : content}</FloatingPortal>;
}
