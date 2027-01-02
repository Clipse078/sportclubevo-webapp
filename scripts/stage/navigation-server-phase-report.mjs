// No raw server log, request payload, correlation identifier, error message,
// arbitrary fields or role data is retained. Only named timing phases.
const steps = new Set([
  "layout-auth", "layout-tenant", "layout-nav-profile", "layout-nav-permissions",
  "layout-participation-nav", "layout-nav-vereinsleitung", "auth", "tenant",
  "person-first-name", "dashboard-context", "actor-context", "command-center-prep",
  "command-center-data", "programme", "personal-work", "command-center-total",
  "workspace-programme", "workspace-tasks", "workspace-attention", "workspace-quickaccess",
  "quickaccess-pins", "quickaccess-secondary", "quickaccess-create-menu",
]);
const milestones = new Set(["T0_REQUEST", "T1_AUTH", "T2_TENANT", "T_LAYOUT_NAV_READY", "T1_SHELL", "T3_ACTOR", "T4_SHELL", "T_WORKSPACE_READY"]);
export function serverPhaseEvents(log, visit) {
  const prefix = "[SCE-HOTFIX-LOGIN-01] cid=sce-nav-phase-" + visit + " ";
  const events = [];
  for (const line of log.split("\n")) {
    const offset = line.indexOf(prefix);
    if (offset < 0) continue;
    const text = line.slice(offset + prefix.length).trim();
    const phase = /^step=([a-z0-9-]+) elapsedMs=(\d+) phase=(start|done)$/.exec(text);
    const finish = /^step=([a-z0-9-]+):done durationMs=(\d+) elapsedMs=(\d+)(?:\s|$)/.exec(text);
    const marker = /^milestone=([A-Z0-9_]+) elapsedMs=(\d+)$/.exec(text);
    if (phase && steps.has(phase[1])) events.push({ step: phase[1], atMs: Number(phase[2]), phase: phase[3] });
    else if (finish && steps.has(finish[1])) events.push({ step: finish[1], atMs: Number(finish[3]), durationMs: Number(finish[2]), phase: "done" });
    else if (marker && milestones.has(marker[1])) events.push({ milestone: marker[1], atMs: Number(marker[2]) });
  }
  return events.filter(event => Number.isFinite(event.atMs) && (!("durationMs" in event) || Number.isFinite(event.durationMs)));
}

// A trace-init marker alone is not evidence of any actual awaited work.
export function serverPhaseCoverage(events) {
  const done = step => events.some(event => event.step === step && event.phase === "done");
  return {
    layout: done("layout-auth") && events.some(event => event.milestone === "T_LAYOUT_NAV_READY"),
    page: done("auth") && events.some(event => event.milestone === "T4_SHELL"),
    workspace: ["programme", "tasks", "attention", "quickaccess"].every(section => done("workspace-" + section)) &&
      events.some(event => event.milestone === "T_WORKSPACE_READY"),
    available: events.some(event => event.phase === "done" || (event.milestone && event.milestone !== "T0_REQUEST")),
  };
}
