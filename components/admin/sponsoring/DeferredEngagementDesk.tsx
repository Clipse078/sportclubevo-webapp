"use client";

import dynamic from "next/dynamic";
import { useState, type ComponentProps } from "react";
import type { EngagementDesk } from "./EngagementDesk";

const Desk = dynamic(() => import("./EngagementDesk").then(m => m.EngagementDesk), {
  loading: () => <p role="status">Abrechnung wird geladen …</p>,
});

export function DeferredEngagementDesk(props: ComponentProps<typeof EngagementDesk>) {
  // Preserve edits on collapse. Only the first expansion mounts the workspace.
  const [visited, setVisited] = useState(false);
  return <details className="sce-premium-surface mb-4 rounded-2xl border border-[var(--border)] px-4"
    onToggle={event => { if (event.currentTarget.open) setVisited(true); }}>
    <summary className="cursor-pointer font-semibold py-3 focus-visible:outline-2 focus-visible:outline-offset-2">
      Abrechnung &amp; Jahresplanung · {props.deals.length} Engagements
    </summary>
    {visited && <Desk {...props} />}
  </details>;
}
