"use client";

import { useCallback, useState, type SyntheticEvent } from "react";

/** Native disclosure remains operable before hydration. Mount expensive
 * controls on the first real reveal and retain them across closing/reopening. */
export function useDeferredDisclosure() {
  const [requested, setRequested] = useState(false);
  const attachDisclosure = useCallback((node: HTMLDetailsElement | null) => {
    if (node?.open) setRequested(true);
  }, []);
  const onToggle = useCallback((event: SyntheticEvent<HTMLDetailsElement>) => {
    if (event.currentTarget.open) setRequested(true);
  }, []);
  return [requested, attachDisclosure, onToggle] as const;
}
