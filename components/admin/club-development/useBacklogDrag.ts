"use client";

import { useCallback, useEffect, useRef, useState, type PointerEvent, type RefObject } from "react";

type Session = { pointer: number; from: number; startY: number; y: number; x: number; active: boolean };
type Preview = { from: number; to: number };

function scrollParent(element: HTMLElement) {
  for (let node = element.parentElement; node; node = node.parentElement) {
    if (/(auto|scroll)/.test(getComputedStyle(node).overflowY) && node.scrollHeight > node.clientHeight) return node;
  }
  return document.scrollingElement;
}

export function useBacklogDrag(
  list: RefObject<HTMLOListElement | null>,
  move: (from: number, to: number) => void,
  disabled: boolean,
) {
  const session = useRef<Session | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);

  function cancel() {
    session.current = null;
    setPreview(null);
  }

  const target = useCallback((x: number, y: number) => {
    const row = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-rank-index]");
    return row && row.parentElement === list.current ? Number(row.dataset.rankIndex) : -1;
  }, [list]);

  const update = useCallback((drag: Session) => {
    const to = target(drag.x, drag.y);
    setPreview(previous => previous?.to === to && previous.from === drag.from ? previous : { from: drag.from, to });
  }, [target]);

  const active = preview !== null;
  useEffect(() => {
    if (!active || !list.current) return;
    const parent = scrollParent(list.current);
    let frame = 0;
    function tick() {
      const drag = session.current;
      if (!drag || !parent) return;
      const bounds = parent === document.scrollingElement ? null : parent.getBoundingClientRect();
      const top = Math.max(bounds?.top ?? 0, 0);
      const bottom = Math.min(bounds?.bottom ?? innerHeight, innerHeight);
      const rect = list.current?.getBoundingClientRect();
      if (rect && drag.x >= rect.left && drag.x <= rect.right && drag.y >= top && drag.y <= bottom) {
        const delta = drag.y < top + 64 ? -10 : drag.y > bottom - 90 ? 10 : 0;
        if (delta) {
          const before = parent.scrollTop;
          parent.scrollTop += delta;
          if (before !== parent.scrollTop) update(drag);
        }
      }
      frame = requestAnimationFrame(tick);
    }
    function escape(event: KeyboardEvent) {
      if (event.key === "Escape") cancel();
    }
    frame = requestAnimationFrame(tick);
    window.addEventListener("blur", cancel);
    window.addEventListener("keydown", escape);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("blur", cancel);
      window.removeEventListener("keydown", escape);
    };
  }, [active, list, update]);

  function handle(from: number) {
    return {
      onPointerDown(event: PointerEvent<HTMLButtonElement>) {
        if (disabled || !event.isPrimary || event.button !== 0 || session.current) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        session.current = { pointer: event.pointerId, from, startY: event.clientY, x: event.clientX, y: event.clientY, active: false };
      },
      onPointerMove(event: PointerEvent<HTMLButtonElement>) {
        const drag = session.current;
        if (!drag || drag.pointer !== event.pointerId || disabled) return;
        drag.x = event.clientX;
        drag.y = event.clientY;
        if (!drag.active && Math.abs(drag.startY - drag.y) < 6) return;
        drag.active = true;
        update(drag);
      },
      onPointerUp(event: PointerEvent<HTMLButtonElement>) {
        const drag = session.current;
        if (!drag || drag.pointer !== event.pointerId) return;
        cancel();
        if (disabled) return;
        if (!drag.active) {
          event.currentTarget.closest("li")?.querySelector<HTMLInputElement>("input[type=number]")?.focus();
          return;
        }
        const to = target(event.clientX, event.clientY);
        if (to >= 0) move(drag.from, to);
      },
      onPointerCancel: cancel,
      onLostPointerCapture: cancel,
    };
  }

  return { preview, handle };
}
