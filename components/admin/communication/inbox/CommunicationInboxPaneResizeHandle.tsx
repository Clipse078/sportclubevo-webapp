"use client";

import { useEffect, useRef } from "react";
import { cn } from "@/lib/cn";

type CommunicationInboxPaneResizeHandleProps = {
  orientation: "vertical" | "horizontal";
  label: string;
  valueNow: number;
  valueMin: number;
  valueMax: number;
  onResizeDelta: (deltaPx: number) => void;
  onResizeEnd?: () => void;
  /** When true, positive horizontal delta grows the top/left pane. */
  invertDelta?: boolean;
  className?: string;
};

export function CommunicationInboxPaneResizeHandle({
  orientation,
  label,
  valueNow,
  valueMin,
  valueMax,
  onResizeDelta,
  onResizeEnd,
  invertDelta = false,
  className,
}: CommunicationInboxPaneResizeHandleProps) {
  const cancelRef = useRef<(() => void) | null>(null);
  useEffect(() => () => cancelRef.current?.(), [orientation]);

  function onPointerDown(event: React.PointerEvent<HTMLDivElement>) {
    if (event.button !== 0 || cancelRef.current) return;
    event.preventDefault();
    const { pointerId } = event;
    const vertical = orientation === "vertical";
    const start = vertical ? event.clientX : event.clientY;
    const { userSelect, cursor } = document.body.style;
    document.body.style.userSelect = "none";
    document.body.style.cursor = vertical ? "col-resize" : "row-resize";
    let frame = 0;
    let delta = 0;
    let applied = 0;

    // The callback captures the original split. Measure from the same origin
    // throughout the drag, including movements smaller than one percent.
    function apply() {
      frame = 0;
      if (applied === delta) return;
      applied = delta;
      onResizeDelta(invertDelta ? -delta : delta);
    }
    function move(e: PointerEvent) {
      if (e.pointerId !== pointerId) return;
      delta = (vertical ? e.clientX : e.clientY) - start;
      if (!frame) frame = requestAnimationFrame(apply);
    }
    function cleanup() {
      if (frame) cancelAnimationFrame(frame);
      cancelRef.current = null;
      document.body.style.userSelect = userSelect;
      document.body.style.cursor = cursor;
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", finish);
      window.removeEventListener("pointercancel", cancel);
      window.removeEventListener("blur", cancel);
    }
    function finish(e: PointerEvent) {
      if (e.pointerId !== pointerId) return;
      cleanup();
      delta = (vertical ? e.clientX : e.clientY) - start;
      apply();
      if (delta !== 0) onResizeEnd?.();
    }
    function cancel(e: PointerEvent | FocusEvent) {
      if ("pointerId" in e && e.pointerId !== pointerId) return;
      cleanup();
      if (applied !== 0) onResizeDelta(0);
    }
    cancelRef.current = cleanup;
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", finish);
    window.addEventListener("pointercancel", cancel);
    window.addEventListener("blur", cancel);
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    const size = event.currentTarget.parentElement?.getBoundingClientRect();
    const primary = orientation === "vertical" ? size?.width : size?.height;
    const step = Math.max(event.shiftKey ? 24 : 8, (primary ?? 0) * (event.shiftKey ? 0.05 : 0.01));
    const vertical = orientation === "vertical";
    if (vertical && event.key === "ArrowLeft") {
      event.preventDefault();
      onResizeDelta(invertDelta ? step : -step);
      onResizeEnd?.();
    } else if (vertical && event.key === "ArrowRight") {
      event.preventDefault();
      onResizeDelta(invertDelta ? -step : step);
      onResizeEnd?.();
    } else if (!vertical && event.key === "ArrowUp") {
      event.preventDefault();
      onResizeDelta(invertDelta ? step : -step);
      onResizeEnd?.();
    } else if (!vertical && event.key === "ArrowDown") {
      event.preventDefault();
      onResizeDelta(invertDelta ? -step : step);
      onResizeEnd?.();
    }
  }

  return (
    <div
      role="separator"
      aria-orientation={orientation}
      aria-label={label}
      aria-valuemin={valueMin}
      aria-valuemax={valueMax}
      aria-valuenow={valueNow}
      tabIndex={0}
      onPointerDown={onPointerDown}
      onKeyDown={onKeyDown}
      className={cn(
        "group relative z-10 shrink-0 touch-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sce-primary)] motion-reduce:transition-none",
        orientation === "vertical"
          ? "hidden w-2 cursor-col-resize lg:block"
          : "hidden h-2 w-full cursor-row-resize lg:block",
        className,
      )}
      data-testid={
        orientation === "vertical"
          ? "communication-inbox-vertical-resize"
          : "communication-inbox-horizontal-resize"
      }
    >
      <span
        className={cn(
          "absolute bg-[var(--border)] transition group-hover:bg-[var(--sce-accent)] group-focus-visible:bg-[var(--sce-accent)] motion-reduce:transition-none",
          orientation === "vertical"
            ? "inset-y-0 left-1/2 w-px -translate-x-1/2"
            : "inset-x-0 top-1/2 h-px -translate-y-1/2",
        )}
        aria-hidden="true"
      />
    </div>
  );
}
