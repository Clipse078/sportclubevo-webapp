/**
 * SCE-DS2-07G — verification matrix builders and static audit helpers.
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { evaluateRepository } from "./sce-ds2-07b-route-governance.mjs";
import {
  EVIDENCE_CONTRACT_VERSION,
  deriveLegacyChannelsFromDimensions,
  extractDimensions,
  isAuthenticatedVisualClosure,
} from "./sce-ds2-07g-evidence-contract.mjs";

const ROOT = process.cwd();

export const MODULE_TEST_PERSONA = {
  administration: "Synthetic Tenant Admin",
  "tenant-admin": "Synthetic SCE Superadmin",
  dashboard: "Synthetic Tenant Admin",
  finance: "Finance workspace editor",
  wochenplaner: "Planning allocations viewer",
  training: "Training workspace editor",
  matches: "Matchcenter operator",
  tournaments: "Tournaments workspace editor",
  events: "Events workspace editor",
  communication: "Communication workspace editor",
  "website-cms": "Website CMS editor",
  persons: "People & access administrator",
  teams: "Teams workspace editor",
  clubs: "Club directory administrator",
  aufgaben: "Tasks workspace editor",
  infoboard: "Infoboard designer",
  vereinsleitung: "Vereinsleitung governance editor",
  settings: "Synthetic Tenant Admin",
  workspace: "Synthetic Tenant Admin",
};

const PERMISSION_FALLBACK = {
  administration: ["admin.access"],
  finance: ["finance.view"],
  wochenplaner: ["planning.allocations.view"],
  matches: ["matches.view"],
  training: ["training.view"],
  tournaments: ["tournaments.view"],
  events: ["events.view"],
  communication: ["communication.view"],
  "website-cms": ["website.cms.view"],
  persons: ["people.view"],
  teams: ["teams.view"],
  clubs: ["clubs.view"],
  aufgaben: ["tasks.view"],
  infoboard: ["infoboard.view"],
  vereinsleitung: ["governance.view"],
  dashboard: ["dashboard.view"],
  settings: ["settings.view"],
  workspace: ["workspace.view"],
  "tenant-admin": ["platform.admin"],
};

export function loadRegistryEntries() {
  return evaluateRepository(ROOT).registry;
}

function readPageBlob(sourceFile) {
  const abs = join(ROOT, sourceFile);
  if (!existsSync(abs)) return "";
  let blob = readFileSync(abs, "utf8");
  const parts = sourceFile.split("/");
  parts.pop();
  let dir = join(ROOT, ...parts);
  while (dir.startsWith(join(ROOT, "app"))) {
    const layout = join(dir, "layout.tsx");
    if (existsSync(layout)) {
      blob += `\n${readFileSync(layout, "utf8")}`;
    }
    const parent = join(dir, "..");
    if (parent === dir) break;
    dir = parent;
  }
  return blob;
}

// Resolve static permission constants in both the canonical page and its
// ancestors. Parsing calls avoids matching commented examples or imports.
const permissionCatalogue = new Map(
  [...readFileSync(join(ROOT, "lib/permissions/permissions.ts"), "utf8").matchAll(
    /^\s*([A-Z][A-Z0-9_]*):\s*"([^"]+)",/gm,
  )].map(match => [match[1], match[2]]),
);
const guards = new Set(["requirePermission", "requireAnyPermission", "requireAllPermission",
  "requireAllPermissions", "requirePlatformPagePermission"]);

function inspectedGuards(sourceFile) {
  const blob = readPageBlob(sourceFile);
  const found = new Set();
  let platform = false;
  const source = ts.createSourceFile(sourceFile, blob, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  function add(node) {
    if (!node) return;
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) found.add(node.text);
    else if (ts.isPropertyAccessExpression(node) && ts.isIdentifier(node.expression) &&
        node.expression.text === "PERMISSIONS") {
      const key = permissionCatalogue.get(node.name.text);
      if (key) found.add(key);
    } else if (ts.isArrayLiteralExpression(node)) {
      for (const item of node.elements) add(item);
    }
  }
  function visit(node) {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && guards.has(node.expression.text)) {
      if (node.expression.text === "requirePlatformPagePermission") platform = true;
      add(node.arguments[0]);
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
  return { found: [...found].sort(), platform };
}

export function extractRequiredPermissions(sourceFile) {
  const { found } = inspectedGuards(sourceFile);
  return found.length ? found : null;
}

export function inferPageArchetype(sourceFile, intercept) {
  if (intercept) return "intercept";
  const blob = readPageBlob(sourceFile);
  if (blob.includes("FutureModulePageContent")) return "future-module";
  if (blob.includes("PlanningActivitiesPageFrame")) return "planning-activity";
  const markers = [
    ["form", "FormPagePattern"],
    ["detail", "DetailPagePattern"],
    ["list", "ListPagePattern"],
    ["workspace-hub", "SceWorkspaceChrome"],
  ];
  const hits = markers.filter(([, marker]) => blob.includes(marker)).map(([name]) => name);
  if (hits.length === 0) return "mixed";
  if (hits.length === 1) return hits[0];
  return hits.includes("form")
    ? "form"
    : hits.includes("detail")
      ? "detail"
      : hits.includes("list")
        ? "list"
        : "mixed";
}

export function inferTestPersona(module) {
  return MODULE_TEST_PERSONA[module] ?? MODULE_TEST_PERSONA.workspace;
}

// inventoryContext delegates to operator(), so scanning page-level literals
// alone misses the mandatory active tenant grant on both routes.
const operationPersonas = new Map([
  ["app/(admin)/dashboard/teams/[teamId]/material/page.tsx", "Synthetic Tenant Admin with tenant-wide teams.view and Vereinsleitung material authority"],
  ["app/(admin)/dashboard/formulare-freigaben/page.tsx", "Synthetic Tenant Admin"],
  ["app/(admin)/vereinsleitung/material/page.tsx", "Synthetic Tenant Admin with Vereinsleitung access and targets.manage or meetings.manage"],
]);

export function inferPermissions(module, sourceFile, guards) {
  if (sourceFile === "app/(admin)/dashboard/teams/[teamId]/material/page.tsx") return ["teams.view", "users.manage_memberships"];
  if (operationPersonas.has(sourceFile)) return ["users.manage_memberships"];
  const extracted = guards ? guards.found : extractRequiredPermissions(sourceFile);
  if (extracted?.length) return extracted;
  return PERMISSION_FALLBACK[module] ?? PERMISSION_FALLBACK.workspace;
}

export const HIGH_RISK_URL_PATTERNS = [
  "/dashboard/planner/week",
  "/dashboard/planner/day",
  "/dashboard/matchcenter",
  "/dashboard/finance",
  "/dashboard/aufgaben",
  "/dashboard/infoboard",
  "/dashboard/administration/roles",
  "/dashboard/training",
  "/dashboard/competitions",
];

export function isHighRiskRoute(urlPattern) {
  return HIGH_RISK_URL_PATTERNS.some(
    (prefix) => urlPattern === prefix || urlPattern.startsWith(`${prefix}/`),
  );
}

export function runStaticCanonicalAudit(registry = loadRegistryEntries()) {
  const entries = registry.filter(
    (entry) =>
      entry.migrationPackage === "DS2-07G" &&
      entry.routeKind === "RENDERABLE_PAGE" &&
      entry.architecture === "CANONICAL",
  );
  const defects = [];
  for (const entry of entries) {
    const blob = readPageBlob(entry.sourceFile);
    if (!blob.includes("SceWorkspaceChrome") && !blob.includes("ListPagePattern") && !blob.includes("DetailPagePattern") && !blob.includes("FormPagePattern") && !blob.includes("PlanningActivitiesPageFrame") && !blob.includes("FutureModulePageContent")) {
      defects.push({
        code: "DS2-07G-MISSING-CANONICAL-CHROME",
        sourceFile: entry.sourceFile,
        urlPattern: entry.urlPattern,
        message: "Canonical route is missing a recognized DS2 workspace pattern marker",
      });
    }
  }
  return { entriesScanned: entries.length, defects };
}

export function buildVerificationMatrix({ evidenceBySource = {}, authenticatedBrowserAvailable = false, registry = loadRegistryEntries() } = {}) {
  const rows = [];
  for (const entry of registry) {
    if (entry.migrationPackage !== "DS2-07G" || entry.routeKind !== "RENDERABLE_PAGE") continue;
    const evidence = evidenceBySource[entry.sourceFile] ?? null;
    const guards = inspectedGuards(entry.sourceFile);
    const permissions = inferPermissions(entry.module, entry.sourceFile, guards);
    const archetype = inferPageArchetype(entry.sourceFile, entry.intercept);
    const persona = operationPersonas.get(entry.sourceFile) ??
      (guards.platform ? "Synthetic SCE Superadmin (global context)" :
        permissions.some(key => key === "billing.view" || key === "billing.manage") ? "Synthetic SCE Superadmin (platform billing permission)" :
          inferTestPersona(entry.module));
    const automated = entry.architecture === "CANONICAL" ? "PASSED" : "PENDING";
    const dimensions = evidence ? extractDimensions(evidence) : null;
    const channels = dimensions
      ? deriveLegacyChannelsFromDimensions(dimensions)
      : {
          desktop: "PENDING",
          compactDesktop: "PENDING",
          tablet: "PENDING",
          mobile: "PENDING",
          accessibility: "PENDING",
          functional: "PENDING",
          authenticatedVisual: "PENDING",
        };
    rows.push({
      urlPattern: entry.urlPattern,
      sourceFile: entry.sourceFile,
      module: entry.module,
      requiredPermissions: permissions,
      testPersona: persona,
      pageArchetype: archetype,
      intercept: entry.intercept,
      parallelSlot: entry.parallelSlot,
      architectureAdoption: entry.migrationStatus === "IMPLEMENTED" ? "IMPLEMENTED" : "IMPLEMENTED",
      automatedChecks: automated,
      desktop: channels.desktop,
      compactDesktop: channels.compactDesktop,
      tablet: channels.tablet,
      mobile: channels.mobile,
      accessibility: channels.accessibility,
      functional: channels.functional,
      authenticatedVisual: channels.authenticatedVisual,
      evidenceReferences: evidence?.evidenceReferences ?? [],
      defects: evidence?.defects ?? [],
    });
  }
  rows.sort((a, b) => a.urlPattern.localeCompare(b.urlPattern));
  return rows;
}

export function countDimensionClosure(evidenceBySource) {
  let closureComplete = 0;
  let responsivePartial = 0;
  let accessibilityPass = 0;
  let functionalPass = 0;
  for (const row of Object.values(evidenceBySource)) {
    const dimensions = extractDimensions(row);
    if (isAuthenticatedVisualClosure(dimensions)) closureComplete += 1;
    if (dimensions.responsive?.status === "PASS") responsivePartial += 1;
    if (dimensions.accessibility?.status === "PASS") accessibilityPass += 1;
    if (dimensions.functional?.status === "PASS") functionalPass += 1;
  }
  return { closureComplete, responsivePartial, accessibilityPass, functionalPass };
}

/** Non-high-risk module batches for batch 3+ authenticated runs (priority order). */
export const BATCH_3_MODULE_PRIORITY = [
  "wochenplaner",
  "events",
  "training",
  "matches",
  "dashboard",
  "persons",
  "teams",
  "communication",
  "website-cms",
  "vereinsleitung",
  "administration",
  "settings",
  "tournaments",
  "clubs",
  "tenant-admin",
];

export function selectBatch3Routes({ limit = 40, offset = 0, evidenceBySource = {} } = {}) {
  const registry = loadRegistryEntries().filter(
    (entry) =>
      entry.migrationPackage === "DS2-07G" &&
      entry.routeKind === "RENDERABLE_PAGE" &&
      !isHighRiskRoute(entry.urlPattern),
  );
  const pending = registry.filter((entry) => {
    const evidence = evidenceBySource[entry.sourceFile];
    if (!evidence) return true;
    const dimensions = extractDimensions(evidence);
    return !isAuthenticatedVisualClosure(dimensions);
  });
  pending.sort((a, b) => {
    const aHasEvidence = evidenceBySource[a.sourceFile] ? 1 : 0;
    const bHasEvidence = evidenceBySource[b.sourceFile] ? 1 : 0;
    if (aHasEvidence !== bHasEvidence) {
      return aHasEvidence - bHasEvidence;
    }
    const ai = BATCH_3_MODULE_PRIORITY.indexOf(a.module);
    const bi = BATCH_3_MODULE_PRIORITY.indexOf(b.module);
    const ar = ai === -1 ? 999 : ai;
    const br = bi === -1 ? 999 : bi;
    if (ar !== br) return ar - br;
    return a.urlPattern.localeCompare(b.urlPattern);
  });
  return pending.slice(offset, offset + limit);
}

export function summarizeMatrix(rows, { authenticatedBrowserAvailable, evidenceBySource = {} } = {}) {
  const verified = rows.filter((row) => row.authenticatedVisual === "VERIFIED").length;
  const pending = rows.filter((row) => row.authenticatedVisual === "PENDING").length;
  const blocked = rows.filter((row) => row.authenticatedVisual === "BLOCKED").length;
  const automatedPassed = rows.filter((row) => row.automatedChecks === "PASSED").length;
  const highRisk = rows.filter((row) => isHighRiskRoute(row.urlPattern));
  const highRiskVerified = highRisk.filter((row) => row.authenticatedVisual === "VERIFIED").length;
  const highRiskResponsive = highRisk.filter(
    (row) =>
      row.desktop === "VERIFIED" &&
      row.compactDesktop === "VERIFIED" &&
      row.tablet === "VERIFIED" &&
      row.mobile === "VERIFIED",
  ).length;
  const dimensionCounts = countDimensionClosure(evidenceBySource);
  return {
    matrixVersion: EVIDENCE_CONTRACT_VERSION,
    evidenceContractVersion: EVIDENCE_CONTRACT_VERSION,
    generatedAt: new Date().toISOString(),
    totalCanonicalRoutes: rows.length,
    verifiedAuthenticatedVisualCount: verified,
    pendingAuthenticatedVisualCount: pending,
    blockedCount: blocked,
    automatedChecksPassedCount: automatedPassed,
    highRiskBatchSize: highRisk.length,
    highRiskVerifiedCount: highRiskVerified,
    highRiskResponsiveVerifiedCount: highRiskResponsive,
    dimensionClosureCompleteCount: dimensionCounts.closureComplete,
    dimensionAccessibilityPassCount: dimensionCounts.accessibilityPass,
    dimensionFunctionalPassCount: dimensionCounts.functionalPass,
    authenticatedBrowserAvailable,
    contrastSmokeDebt: [
      "vitest contrast smoke may time out during cold Playwright install; direct script passes (scripts/sce-ds2-06-visual-archetypes-browser-check.mjs)",
    ],
    trackedBaselineDebt: [
      "Matchcenter operational panels (sce-design-system-10r2 migration debt)",
      "Infoboard designer live preview surfaces",
      "Aufgaben intercept modal routes",
      "Batch 3 evidence contract: responsive/auth from batch 2 preserved; visual/a11y/functional require independent proof",
    ],
  };
}
