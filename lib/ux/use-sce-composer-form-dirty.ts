"use client";

import { useEffect, useRef } from "react";
import { useOptionalContextDirtyNavigation } from "@/lib/context-tabs";
import { sceSerializeFormSnapshot } from "@/lib/ux/sce-composer-form-snapshot";

type Options = {
  /** When false, dirty reporting is disabled (e.g. after successful save reset). @default true */
  enabled?: boolean;
  onDirtyChange?: (dirty: boolean) => void;
};

/**
 * Compares live form snapshot to the mount baseline — not merely focused fields.
 */
export function useSceComposerFormDirty(snapshot: unknown, options?: Options) {
  const setDirty = useOptionalContextDirtyNavigation()?.setDirty;
  const enabled = options?.enabled !== false;
  const baselineRef = useRef<string | null>(null);

  const serialized = sceSerializeFormSnapshot(snapshot);

  const onDirtyChange = options?.onDirtyChange;

  useEffect(() => {
    if (!enabled) {
      setDirty?.(false);
      onDirtyChange?.(false);
      return;
    }
    if (baselineRef.current === null) baselineRef.current = serialized;
    const dirty = serialized !== baselineRef.current;
    setDirty?.(dirty);
    onDirtyChange?.(dirty);
  }, [setDirty, enabled, onDirtyChange, serialized]);

  useEffect(
    () => () => {
      setDirty?.(false);
    },
    [setDirty],
  );

  const resetBaseline = () => {
    baselineRef.current = serialized;
    setDirty?.(false);
    options?.onDirtyChange?.(false);
  };

  return { resetBaseline };
}
