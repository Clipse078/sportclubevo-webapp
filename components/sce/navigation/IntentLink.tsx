"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ComponentProps } from "react";
import { allowRoutePrefetch } from "@/lib/nav/use-permission-aware-route-prefetch";

/** Opt into Next's automatic prefetch for the intended link only. */
export default function IntentLink({ onFocus, onPointerEnter, onPointerLeave, onPointerCancel, ...props }: ComponentProps<typeof Link>) {
  const [target, setTarget] = useState<typeof props.href | null>(null);
  const timer = useRef<number | undefined>(undefined);
  function cancelHover() {
    window.clearTimeout(timer.current);
    timer.current = undefined;
  }
  useEffect(() => cancelHover, [props.href, props.prefetch]);
  function warm() {
    cancelHover();
    if (props.prefetch === false) return;
    if (allowRoutePrefetch()) setTarget(props.href);
  }
  return (
    <Link
      {...props}
      prefetch={props.prefetch === false || target !== props.href ? false : null}
      onFocus={event => {
        onFocus?.(event);
        if (!event.defaultPrevented) warm();
      }}
      onPointerEnter={event => {
        onPointerEnter?.(event);
        if (event.defaultPrevented || event.pointerType !== "mouse" || props.prefetch === false || target === props.href) return;
        // Avoid warming every destination crossed on the way to another item.
        cancelHover();
        timer.current = window.setTimeout(warm, 80);
      }}
      onPointerLeave={event => {
        cancelHover();
        onPointerLeave?.(event);
      }}
      onPointerCancel={event => {
        cancelHover();
        onPointerCancel?.(event);
      }}
    />
  );
}
