"use client";

import Link from "next/link";
import { useState, type ComponentProps } from "react";
import { allowRoutePrefetch } from "@/lib/nav/use-permission-aware-route-prefetch";

/** Opt into Next's automatic prefetch for the intended link only. */
export default function IntentLink({ onFocus, onPointerEnter, ...props }: ComponentProps<typeof Link>) {
  const [target, setTarget] = useState<typeof props.href | null>(null);
  function warm() {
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
        if (!event.defaultPrevented && event.pointerType === "mouse") warm();
      }}
    />
  );
}
