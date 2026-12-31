"use client";

import { useEffect, useMemo, useState } from "react";
import {
  measureActivityContentClipping,
  resolveActivityClippedDetailOffer,
  type ActivityClippedDetailGeometry,
} from "@/lib/planning-hub/activity-clipped-detail";

/**
 * Keeps clipped-detail offer in sync with rendered card geometry (ResizeObserver).
 * Scoped to one activity/cluster card — no planner-wide measurement loop.
 */
export function useActivityClippedDetailOffer(
  node: HTMLElement | null,
  geometry: ActivityClippedDetailGeometry,
): boolean {
  const { blockWidthPx, blockHeightPx, compact, layoutWidthPx, layoutHeightPx } = geometry;
  const measureGeometry = useMemo(() => ({
    blockWidthPx, blockHeightPx, compact, layoutWidthPx, layoutHeightPx,
  }), [blockWidthPx, blockHeightPx, compact, layoutWidthPx, layoutHeightPx]);
  const [measurement, setMeasurement] = useState<{
    node: HTMLElement;
    geometry: typeof measureGeometry;
    offer: boolean;
  } | null>(null);

  useEffect(() => {
    if (!node) return;

    const measure = () => {
      const clipping = measureActivityContentClipping(node);
      if (clipping.blockWidthPx <= 0 && clipping.blockHeightPx <= 0) {
        return;
      }
      setMeasurement({
        node,
        geometry: measureGeometry,
        offer: resolveActivityClippedDetailOffer(measureGeometry, {
          blockWidthPx: clipping.blockWidthPx,
          blockHeightPx: clipping.blockHeightPx,
          contentOverflow: clipping.contentOverflow,
        }),
      });
    };

    measure();

    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => measure());
    observer.observe(node);
    return () => observer.disconnect();
  }, [node, measureGeometry]);

  if (measurement?.node === node && measurement.geometry === measureGeometry) return measurement.offer;
  return resolveActivityClippedDetailOffer(geometry, null);
}
