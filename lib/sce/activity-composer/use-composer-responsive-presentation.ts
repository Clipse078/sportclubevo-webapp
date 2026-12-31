"use client";

import { useSyncExternalStore } from "react";
import type {
  SceActivityComposerContainerMode,
  SceActivityComposerResolvedPresentation,
} from "./types";

/** Canonical narrow breakpoint — aligned with app/globals.css sidebar collapse at 768px. */
export const SCE_ACTIVITY_COMPOSER_FULLSCREEN_MAX_WIDTH_PX = 768;

export function resolveComposerPresentation(
  containerMode: SceActivityComposerContainerMode,
  viewportWidth: number,
): SceActivityComposerResolvedPresentation {
  if (containerMode === "page") {
    return "page";
  }
  if (viewportWidth <= SCE_ACTIVITY_COMPOSER_FULLSCREEN_MAX_WIDTH_PX) {
    return "fullscreen";
  }
  return "overlay";
}

function subscribeViewport(notify:()=>void) {
  window.addEventListener("resize",notify);
  return ()=>window.removeEventListener("resize",notify);
}
function getViewportWidth() { return window.innerWidth; }
function getServerViewportWidth() { return Number.POSITIVE_INFINITY; }

export function useComposerResponsivePresentation(
  containerMode: SceActivityComposerContainerMode,
): SceActivityComposerResolvedPresentation {
  const width=useSyncExternalStore(subscribeViewport,getViewportWidth,getServerViewportWidth);
  return resolveComposerPresentation(containerMode,width);
}
