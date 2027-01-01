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

function subscribeWidth(notify: () => void) {
  window.addEventListener("resize", notify);
  return () => window.removeEventListener("resize", notify);
}

const narrow = () => window.innerWidth <= SCE_ACTIVITY_COMPOSER_FULLSCREEN_MAX_WIDTH_PX;
const desktop = () => false;
const noSubscription = () => () => {};

export function useComposerResponsivePresentation(
  containerMode: SceActivityComposerContainerMode,
): SceActivityComposerResolvedPresentation {
  const page = containerMode === "page";
  const small = useSyncExternalStore(page ? noSubscription : subscribeWidth, page ? desktop : narrow, desktop);
  return page ? "page" : small ? "fullscreen" : "overlay";
}
