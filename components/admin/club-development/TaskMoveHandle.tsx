"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { GripVertical } from "lucide-react";
import type { TaskStatus } from "@prisma/client";
import {
  allowedVereinsentwicklungStatusTransitions,
  vereinsentwicklungTaskStatusLabel,
} from "@/lib/club-development/vereinsentwicklung-task-status";
import styles from "./GoalBoard.module.css";

type Gesture = { pointer: number; x: number; y: number; started: boolean };

export function TaskMoveHandle({ title, status, compact, onMove }: {
  title: string;
  status: TaskStatus;
  compact: boolean;
  onMove: (value: TaskStatus) => void;
}) {
  const gesture = useRef<Gesture | null>(null);
  const suppressClick = useRef(false);
  const tray = useRef<HTMLDivElement>(null);
  const [edge, setEdge] = useState<"top" | "bottom" | null>(null);
  const [hover, setHover] = useState<TaskStatus | null>(null);
  const options = allowedVereinsentwicklungStatusTransitions(status).filter(item => item !== status);

  function reset() {
    gesture.current = null;
    setEdge(null);
    setHover(null);
  }

  useEffect(() => {
    if (!edge) return;
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") reset(); };
    window.addEventListener("keydown", escape);
    window.addEventListener("blur", reset);
    return () => {
      window.removeEventListener("keydown", escape);
      window.removeEventListener("blur", reset);
    };
  }, [edge]);

  function destination(x: number, y: number) {
    const element = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-task-destination]");
    if (!element || !tray.current?.contains(element)) return null;
    return options.find(item => item === element.dataset.taskDestination) ?? null;
  }

  if (!options.length) return null;
  return <>
    <button type="button" className={styles.grip} aria-label={"Status ändern für " + title}
      title="Zum Verschieben ziehen oder Status auswählen"
      onPointerDown={event => {
        suppressClick.current = false;
        if (!event.isPrimary || event.button !== 0 || (!compact && event.pointerType === "mouse")) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        gesture.current = { pointer: event.pointerId, x: event.clientX, y: event.clientY, started: false };
      }}
      onPointerMove={event => {
        const start = gesture.current;
        if (!start || start.pointer !== event.pointerId) return;
        if (!start.started) {
          if (Math.hypot(event.clientX - start.x, event.clientY - start.y) < 7) return;
          start.started = true;
          suppressClick.current = true;
          setEdge(start.y > window.innerHeight / 2 ? "top" : "bottom");
          return;
        }
        setHover(destination(event.clientX, event.clientY));
      }}
      onPointerUp={event => {
        const start = gesture.current;
        if (!start || start.pointer !== event.pointerId) return;
        const target = start.started && destination(event.clientX, event.clientY);
        reset();
        if (target) onMove(target);
      }}
      onLostPointerCapture={reset}
      onPointerCancel={reset}
      onClick={event => {
        if (event.detail && suppressClick.current) return;
        event.currentTarget.closest("article")?.querySelector("select")?.focus();
      }}>
      <GripVertical size={18} aria-hidden />
    </button>
    {edge && createPortal(
      <div ref={tray} data-edge={edge} className={styles.destinations} aria-hidden>
        <strong>{title}</strong>
        {options.map(item => <span key={item} data-task-destination={item} data-target={hover===item}>
          {vereinsentwicklungTaskStatusLabel(item)}
        </span>)}
      </div>, document.body)}
  </>;
}
