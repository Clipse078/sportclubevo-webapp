import { cache } from "react";
import { startupTimingPreview } from "@/lib/db/preview-capacity";

// Request times stay in React's render scope. Instance marks contain no request data.
const request = cache(() => ({ start: performance.now(), auth: 0 }));
export function startDashboardAuthTimer() {
  if (!startupTimingPreview()) return;
  const sample = request();
  return () => { sample.auth = Math.round(performance.now() - sample.start); };
}

export function dashboardPhase() {
  if (!startupTimingPreview()) return undefined;
  return Math.round(performance.now() - request().start);
}

export function dashboardStartup() {
  if (!startupTimingPreview()) return undefined;
  const sample = request();
  const at = (name: string) => performance.getEntriesByName(name, "mark")[0]?.startTime;
  const elapsed = (start: number | undefined, end: number | undefined) =>
    start === undefined || end === undefined ? null : Math.round(end - start);
  const pool = at("sce-pool-start");
  return JSON.stringify({
    adapterImport: elapsed(at("sce-runtime-prepare"), at("sce-runtime-adapter")),
    poolFromRegister: elapsed(at("sce-runtime-registered"), pool),
    connectionReadyFromAuth: elapsed(sample.start, at("sce-pool-connected")),
    instanceAgeAtAuth: Math.round(sample.start),
    poolStartFromAuth: elapsed(sample.start, pool),
    firstClientFromAuth: elapsed(sample.start, at("sce-client-start")),
    register: elapsed(0, at("sce-runtime-registered")),
    registerToAuth: elapsed(at("sce-runtime-registered"), sample.start),
    firstPool: pool !== undefined && pool >= sample.start,
    poolConnect: elapsed(pool, at("sce-pool-connected")),
    clientInit: elapsed(at("sce-client-start"), at("sce-client-ready")),
    engine: elapsed(at("sce-client-ready"), at("sce-engine-ready")),
    auth: sample.auth,
    greeting: dashboardPhase(),
  });
}
