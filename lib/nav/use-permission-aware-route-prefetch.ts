"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { buildNavigationHref, type AppNavigationModel } from "@/lib/nav/app-navigation-model";

export function allowRoutePrefetch() {
  const connection = (navigator as Navigator & {
    connection?: { saveData?: boolean; effectiveType?: string };
  }).connection;
  return !connection?.saveData && !connection?.effectiveType?.includes("2g");
}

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
  const target = model.domains.find(domain => domain.id === openId)?.defaultDestination.href;
  useEffect(() => {
    if (!target || !allowRoutePrefetch() || target.split("?")[0] === pathname) return;
    const timer = window.setTimeout(() => {
      router.prefetch(buildNavigationHref(target, season));
    }, 150);
    return () => window.clearTimeout(timer);
  }, [router, target, season, pathname]);
}
