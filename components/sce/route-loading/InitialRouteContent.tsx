import { Suspense, type ReactNode } from "react";
import { resolveBeforeInitialRenderDeadline } from "@/lib/sce/initial-render-budget";

async function PendingRoute({view}:{view:Promise<ReactNode>}) {
  return await view;
}

/** Preserve the exact caller-provided loading surface for genuinely slow
 * requests. Fast authorized reads do not need an automatic streamed reveal. */
export async function renderInitialRoute(view:Promise<ReactNode>, deadline:number, fallback:ReactNode) {
  const result = await resolveBeforeInitialRenderDeadline(view, deadline);
  return result.kind === "ready" ? result.value : (
    <Suspense fallback={fallback}>
      <PendingRoute view={view} />
    </Suspense>
  );
}
