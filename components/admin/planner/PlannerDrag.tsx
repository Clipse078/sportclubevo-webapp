"use client";

import { useCallback, useEffect, useRef, useState, type PointerEvent } from "react";
import { createPortal } from "react-dom";
import { GripVertical } from "lucide-react";
import styles from "./PlannerDrag.module.css";

// Resolve drops from the current, local controls only. No external drag payloads.
export function usePlannerDrag() {
  const [origin, setOrigin] = useState<number | null>(null);
  const active = useRef<{ id: number; x: number; y: number; moved: boolean } | null>(null);
  const target = useRef<HTMLElement | null>(null);
  const swallowClick = useRef(false);
  const zone = useRef<HTMLDivElement>(null);
  const mark = useCallback((next: HTMLElement | null) => {
    if (target.current === next) return;
    target.current?.removeAttribute("data-over");
    target.current = next;
    next?.setAttribute("data-over", "true");
  }, []);
  const cancel = useCallback(() => {
    active.current = null;
    mark(null);
    setOrigin(null);
  }, [mark]);
  useEffect(() => {
    if (origin === null) return;
    function escape(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.stopPropagation();
        cancel();
      }
    }
    window.addEventListener("keydown", escape, true);
    window.addEventListener("blur", cancel);
    return () => {
      window.removeEventListener("keydown", escape, true);
      window.removeEventListener("blur", cancel);
    };
  }, [origin, cancel]);
  function hit(e: PointerEvent) {
    const el = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>("[data-plan-drop]");
    return el && zone.current?.contains(el) ? el : null;
  }
  const handlers = {
    onPointerDown(e: PointerEvent<HTMLElement>) {
      if (!e.isPrimary || e.button !== 0) return;
      swallowClick.current = false;
      active.current = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
      e.currentTarget.setPointerCapture?.(e.pointerId);
    },
    onPointerMove(e: PointerEvent<HTMLElement>) {
      const point = active.current;
      if (!point || point.id !== e.pointerId) return;
      if (!point.moved) {
        if (Math.hypot(e.clientX - point.x, e.clientY - point.y) < 6) return;
        point.moved = swallowClick.current = true;
        setOrigin(point.y);
      }
      mark(hit(e));
    },
    onPointerUp(e: PointerEvent<HTMLElement>) {
      const point = active.current;
      if (!point || point.id !== e.pointerId) return;
      const drop = point.moved ? hit(e) : null;
      cancel();
      if (drop && !drop.matches(":disabled")) drop.click();
    },
    onLostPointerCapture: cancel,
    onPointerCancel: cancel,
  };
  return { origin, zone, handlers, swallowClick };
}

const shortDay = new Intl.DateTimeFormat("de-CH", { weekday: "short", timeZone: "UTC" });

export function MoveHandle({ days, title, id, expanded, choose }: {
  days: readonly {dayKey: string}[]; title: string; id: string; expanded: boolean; choose: (day?: string) => void;
}) {
  const { origin, zone, handlers, swallowClick } = usePlannerDrag();
  return <>
    <button type="button" {...handlers} id={"move-" + id} aria-expanded={expanded}
      className={styles.handle} aria-label={"Verschieben · " + title}
      title="Auf einen Tag ziehen oder Termine anzeigen"
      onClick={e => { if (!e.detail || !swallowClick.current) choose(); }}>
      <GripVertical size={16} aria-hidden/>Verschieben
    </button>
    {origin !== null && createPortal(
      <div ref={zone} className={styles.tray} style={origin > window.innerHeight / 2
        ? { bottom: window.innerHeight - origin + 24 } : { top: origin + 24 }}>
        <strong>Auf einen Tag ziehen · Verfügbarkeit prüfen</strong>
        <div>{days.map(({dayKey}) => <button type="button" tabIndex={-1} key={dayKey}
          data-plan-drop="" onClick={() => choose(dayKey)}>
          {shortDay.format(new Date(dayKey+"T12:00Z"))}<b>{Number(dayKey.slice(-2))}</b>
        </button>)}</div>
      </div>, document.body)}
  </>;
}
