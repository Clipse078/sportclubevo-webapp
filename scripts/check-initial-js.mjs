// Local client dependency estimate. Excludes Next/React, server actions and lazy chunks.
// This catches accidental eager imports without needing a deployment or database.
import { build } from "esbuild";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { gzipSync } from "node:zlib";
import assert from "node:assert/strict";

const targets = [
  ["components/admin/aufgaben/contextual/ContextualTaskCreateFormBody.tsx", 22000],
  ["components/admin/club-development/ClubDevelopmentOverviewPageClient.tsx", 31000],
  ["components/admin/club-development/UmsetzungsplanungWorkspace.tsx", 70000],
  ["components/admin/club-development/DevelopmentSprintDetailWorkspace.tsx", 25000],
  ["components/admin/club-development/DevelopmentSprintBoard.tsx", 26000],
  ["components/admin/meetings/workspace/MeetingWorkspace.tsx", 81000],
  ["components/admin/planner/WeekPlannerWorkspace.tsx", 135000],
  ["components/admin/targets/TargetNewPageClient.tsx", 35000],
  ["components/admin/layout/AppShellNavigation.tsx", 57000],
  ["components/admin/layout/AdaptiveClubNavigation.tsx", 57000],
  ["components/ui/dashboard/PersonalQuickAccess.tsx", 38000],
  ["components/ui/dashboard/PersonalDashboardWorkspace.tsx", 69000],
  ["components/admin/layout/AccountMenu.tsx", 14500],
  ["components/admin/layout/AppTopNav.tsx", 38500],
  ["components/admin/targets/CreateTargetWorkspaceCollapsibleCard.tsx", 20000],
];

async function initialBytes(entry) {
  const { metafile, outputFiles } = await build({
    entryPoints: [entry],
    bundle: true,
    platform: "browser",
    format: "esm",
    minify: true,
    splitting: true,
    write: false,
    metafile: true,
    outdir: "performance-check",
    external: ["react", "react-dom", "next"],
    loader: { ".css": "empty" },
    plugins: [{
      name: "server-actions",
      setup(builder) {
        builder.onLoad({ filter: /\.[jt]sx?$/ }, ({ path }) => {
          if (path.includes("node_modules")) return;
          if (/^\s*["']use server["']/.test(readFileSync(path, "utf8"))) {
            return { contents: "module.exports = {}" };
          }
        });
      },
    }],
  });
  const outputs = metafile.outputs;
  const root = Object.keys(outputs).find(key => outputs[key].entryPoint === entry);
  assert(root, "Missing entry " + entry);
  const seen = new Set();
  function visit(key) {
    if (seen.has(key)) return;
    seen.add(key);
    for (const dep of outputs[key].imports) {
      if (!dep.external && dep.kind !== "dynamic-import") visit(dep.path);
    }
  }
  visit(root);
  const files = new Map(outputFiles.map(file => [file.path, file.contents]));
  return [...seen].reduce((sum, key) => sum + gzipSync(files.get(resolve(key))).length, 0);
}

for (const [entry, limit] of targets) {
  const bytes = await initialBytes(entry);
  console.log(entry, bytes, "gzip bytes, budget", limit);
  if (bytes > limit) process.exitCode = 1;
}
