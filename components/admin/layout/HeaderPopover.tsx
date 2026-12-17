"use client";

import { allowRoutePrefetch } from "@/lib/nav/route-prefetch-policy";
import { useEffect, useState, type ComponentProps } from "react";

type Surface = typeof import("@/components/ui/Popover").PopoverContent;
// Cache the component code only. Each opening receives fresh props and children.
let loaded: Surface | null = null;
let pending: Promise<Surface> | undefined;
function loadPopover() {
  return pending ??= import("@/components/ui/Popover")
    .then(module => {
      loaded = module.PopoverContent;
      return module.PopoverContent;
    })
    .catch(error => {
      pending = undefined;
      throw error;
    });
}
export const warmPopover = () => {
  if (allowRoutePrefetch()) void loadPopover().catch(() => undefined);
};

type Props = ComponentProps<Surface>;

// The trigger stays interactive while the positioning library loads.
export function HeaderPopover(props: Props) {
  const { anchorRef, onOpenChange, open } = props;
  const [PopoverContent, setPopover] = useState<Surface | null>(() => loaded);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!open || PopoverContent) return;
    let cancelled = false;
    const dismiss = (event: Event) => {
      if (event.type === "keydown" && (event as KeyboardEvent).key !== "Escape") return;
      if (event.type === "pointerdown" && anchorRef.current?.contains(event.target as Node)) return;
      cancelled = true;
      onOpenChange(false);
    };
    document.addEventListener("keydown", dismiss);
    document.addEventListener("pointerdown", dismiss);
    void loadPopover().then((component) => {
      if (!cancelled) setPopover(() => component);
    }, () => {
      if (!cancelled) {
        setFailed(true);
      }
    });
    return () => {
      cancelled = true;
      document.removeEventListener("keydown", dismiss);
      document.removeEventListener("pointerdown", dismiss);
    };
  }, [open, PopoverContent, anchorRef, onOpenChange]);

  if (failed) return <span role="alert">Menü konnte nicht geladen werden. Bitte erneut öffnen.</span>;
  if (!PopoverContent) return <span className="sr-only" role="status">Menü wird geladen …</span>;
  return <PopoverContent {...props} />;
}
