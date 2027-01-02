import assert from "node:assert/strict";
import { test } from "node:test";
import { serverPhaseEvents, serverPhaseCoverage } from "./navigation-server-phase-report.mjs";

test("exports only the intended visit's allowlisted numeric server events", () => {
  const prefix = "[SCE-HOTFIX-LOGIN-01] cid=sce-nav-phase-0 ";
  const log = [
    prefix + "step=layout-auth elapsedMs=1 phase=start",
    prefix + "step=layout-auth elapsedMs=7 phase=done",
    prefix + "step=layout-nav-profile:done durationMs=4 elapsedMs=11 private=never-export",
    prefix + "milestone=T_LAYOUT_NAV_READY elapsedMs=12",
    prefix + "step=quickaccess-create-menu:done durationMs=9 elapsedMs=14 private=never-export",
    prefix + "step=unapproved-identifier elapsedMs=15 phase=done",
    prefix + "step=layout-auth elapsedMs=17 phase=failure message=private",
    prefix + "meta=request requestClass=document-navigation accept=private",
    "[SCE-HOTFIX-LOGIN-01] cid=sce-nav-phase-1 step=layout-auth elapsedMs=99 phase=done",
    prefix + "ledger=db raw=private",
  ].join("\n");
  assert.deepEqual(serverPhaseEvents(log, 0), [
    { step: "layout-auth", atMs: 1, phase: "start" },
    { step: "layout-auth", atMs: 7, phase: "done" },
    { step: "layout-nav-profile", atMs: 11, durationMs: 4, phase: "done" },
    { milestone: "T_LAYOUT_NAV_READY", atMs: 12 },
    { step: "quickaccess-create-menu", atMs: 14, durationMs: 9, phase: "done" },
  ]);
  assert.deepEqual(serverPhaseEvents(log, 2), []);
});

test("does not mistake duplicated initiation markers for a usable server trace", () => {
  const prefix = "[SCE-HOTFIX-LOGIN-01] cid=sce-nav-phase-0 ";
  const log = [prefix + "milestone=T0_REQUEST elapsedMs=0", prefix + "milestone=T0_REQUEST elapsedMs=0"].join("\n");
  assert.deepEqual(serverPhaseCoverage(serverPhaseEvents(log, 0)), {
    layout:false, page:false, workspace:false, available:false,
  });
});

test("recognizes actual layout, page and independent workspace timing completions", () => {
  const prefix = "[SCE-HOTFIX-LOGIN-01] cid=sce-nav-phase-0 ";
  const log = ["layout-auth", "auth", "workspace-programme", "workspace-tasks", "workspace-attention", "workspace-quickaccess"]
    .map(step => prefix + "step=" + step + " elapsedMs=20 phase=done")
    .concat(["T_LAYOUT_NAV_READY", "T4_SHELL", "T_WORKSPACE_READY"].map(milestone => prefix + "milestone=" + milestone + " elapsedMs=25"))
    .join("\n");
  assert.deepEqual(serverPhaseCoverage(serverPhaseEvents(log, 0)), {
    layout:true, page:true, workspace:true, available:true,
  });
});
