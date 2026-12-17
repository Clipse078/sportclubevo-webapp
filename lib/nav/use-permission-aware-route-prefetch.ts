"use client";

import { useEffect, useRef } from "react";
import { PrefetchKind } from "next/dist/client/components/router-reducer/router-reducer-types";
import { useRouter } from "next/navigation";
import { buildNavigationHref, type AppNavigationModel } from "@/lib/nav/app-navigation-model";
import { allowRoutePrefetch } from "./route-prefetch-policy";

/** Reuse the shell's permission-filtered buildAppNavigationModelForUser result.
 * Only warm the chosen module while its panel stays open.
 */
export function usePermissionAwareRoutePrefetch(
  model: AppNavigationModel,
  openId: string | null,
  season: string | null,
  pathname: string,
) {
  const router = useRouter();
  // Retain only the last hint, never a route response or any session data.
  const recent = useRef<{ href: string; model: AppNavigationModel; until: number } | null>(null);
  const target = model.domains.find(domain => domain.id === openId)?.defaultDestination.href;
  useEffect(() => {
    if (!target || !allowRoutePrefetch() || target.split("?")[0] === pathname) return;
    const timer = window.setTimeout(() => {
      if (!allowRoutePrefetch()) return;
      const href = buildNavigationHref(target, season);
      const now = performance.now();
      const last = recent.current;
      if (last?.model === model && last.href === href && last.until > now) return;
      const hint = { href, model, until: now + 5000 };
      recent.current = hint;
      router.prefetch(href, {
        kind: PrefetchKind.AUTO,
        onInvalidate: () => {
          if (recent.current === hint) recent.current = null;
        },
      });
    }, 150);
    return () => window.clearTimeout(timer);
  }, [router, target, season, pathname, model]);
}
