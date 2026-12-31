"use client";

import {
  useLayoutEffect,
  useRef,
  useSyncExternalStore,
  type MouseEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/cn";
import {
  applySceModalOpenSideEffects,
  releaseSceModalOpenSideEffects,
} from "@/lib/ui/sce-modal-open-lifecycle";
import {
  SCE_OVERLAY_CONTENT_VIEWPORT,
  SCE_OVERLAY_ROOT,
  SCE_OVERLAY_ROOT_ELEVATED,
} from "@/lib/shell/responsive-layout";
import { SCE_DS2_WHITE_EDITION } from "@/lib/design-system/sce-foundation-contract";
import { resolveSceModalOverlayThemeAttribute } from "@/lib/ui/sce-modal-overlay-theme";

export type SceModalOverlayProps = {
  open: boolean;
  onBackdropClick?: () => void;
  children: ReactNode;
  /** Optional test id on the root overlay. */
  testId?: string;
  /** Extra classes on the content viewport (centering region). */
  contentViewportClassName?: string;
  /** Initial focus target (e.g. dialog title) — focused with preventScroll before background is aria-hidden. */
  initialFocusRef?: RefObject<HTMLElement | null>;
  /** Elevated stack layer for nested dialogs (e.g. 08-02 editor over conflict workspace). */
  stackLayer?: "default" | "elevated";
};

/**
 * SCE dialog portal foundation (SCE-RESPONSIVE-01J):
 * viewport-fixed root → transparent interaction layer → sidebar-aware application
 * viewport (flex center) → panel host. Dialog variant components own max-width/height.
 *
 * Portalled to document.body so admin shell transforms never become the containing block.
 */
const subscribePortal = () => () => {};
const getPortalTarget = () => document.body;
const getServerPortalTarget = () => null;

export function SceModalOverlay({
  open,
  onBackdropClick,
  children,
  testId,
  contentViewportClassName,
  initialFocusRef,
  stackLayer = "default",
}: SceModalOverlayProps) {
  /** Client-only portal target — never render overlay inline in the React tree (SCE-RESPONSIVE-01G). */
  const portalTarget = useSyncExternalStore(subscribePortal, getPortalTarget, getServerPortalTarget);
  const openLifecycleRef = useRef<ReturnType<typeof applySceModalOpenSideEffects> | null>(null);

  useLayoutEffect(() => {
    if (!open || !portalTarget) return;

    const backgroundRoots = Array.from(
      document.querySelectorAll<HTMLElement>("[data-sce-modal-background]"),
    );

    openLifecycleRef.current = applySceModalOpenSideEffects({
      initialFocusTarget: initialFocusRef?.current,
      backgroundRoots,
    });

    return () => {
      if (openLifecycleRef.current) {
        releaseSceModalOpenSideEffects({
          backgroundRoots,
          previousFocus: openLifecycleRef.current.previousFocus,
        });
        openLifecycleRef.current = null;
      }
    };
  }, [open, portalTarget, initialFocusRef]);

  if (!open || !portalTarget) return null;

  const overlayTheme = resolveSceModalOverlayThemeAttribute();

  function handleBackdropClick(e: MouseEvent<HTMLDivElement>) {
    if (e.target === e.currentTarget) {
      onBackdropClick?.();
    }
  }

  const overlay = (
    <div
      className={cn(
        SCE_OVERLAY_ROOT,
        stackLayer === "elevated" && SCE_OVERLAY_ROOT_ELEVATED,
      )}
      role="presentation"
      data-state="open"
      data-testid={testId}
      data-stack-layer={stackLayer}
      {...(overlayTheme
        ? { [SCE_DS2_WHITE_EDITION.themeDataAttribute]: overlayTheme }
        : {})}
    >
      <div
        className="sce-modal-overlay-interaction-layer sce-modal-overlay-backdrop"
        aria-hidden="true"
        onClick={handleBackdropClick}
        onWheel={(e) => e.preventDefault()}
      />
      <div className={cn(SCE_OVERLAY_CONTENT_VIEWPORT, contentViewportClassName)}>
        <div className="sce-modal-overlay-panel-host">{children}</div>
      </div>
    </div>
  );

  return createPortal(overlay, portalTarget);
}
