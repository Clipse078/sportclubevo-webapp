// Build only in a disposable QA checkout after the main client has been generated.
// Never migrate, introspect, or replace the canonical schema or client.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import assert from "node:assert/strict";

const require = createRequire(import.meta.url);
const source = readFileSync("prisma/schema.prisma", "utf8").replaceAll("\r", "");
const models = new Set([
  "Tenant", "User", "TenantMembership", "Role", "Permission", "UserRole",
  "RolePermission", "UserPermissionOverride", "Person", "PersonAssignment",
  "OrgUnit", "OrgUnitMembership", "TargetGroup", "Meeting", "Season",
  "Registration", "Team", "TeamSeason",
  "PersonMembership", "NewsArticle", "MediaAsset", "TenantMatchOperationalPolicy",
  "MeetingAgendaItem", "MeetingDecision", "MeetingDecisionApprovalVote",
  "MeetingProtocolApprovalVote", "MeetingLifecycleEvent", "MeetingAction", "MeetingParticipant", "Initiative",
  "Task", "TaskAccessGrant", "TaskAssignee", "TaskFollower", "TaskSeries",
  "TaskSeriesAccessGrant", "TaskComment", "TaskDocumentReference",
  "FinanceConfiguration", "FinanceYear", "FinanceTenantCapability",
]);
// The goals and planning trial has its own projections. Keep the meeting benchmark stable.
const workspace = process.env.SCE_STREAM_SHELL_TRIAL === "1";
if (workspace) {
  for (const model of [
    "Target", "TargetMetric", "InitiativeTargetLink", "GoalTaskRank",
    "ClubStrategy", "ClubStrategyOrgUnitAssignment", "ClubStrategyFocusTarget",
    "DevelopmentSprint", "DevelopmentPlannedSprintRank", "DevelopmentSprintTaskMembership",
  ]) models.add(model);
}
const blocks = [...source.matchAll(/^(generator|datasource|enum|model) (\w+) \{[\s\S]*?^\}/gm)];
const all = new Set(blocks.filter(b => b[1] === "model").map(b => b[2]));
for (const model of models) assert(all.has(model), model);
const selected = blocks.filter(b => b[1] === "model" && models.has(b[2])).map(([block]) =>
  block.split("\n").filter(line => {
    const type = line.match(/^\s+\w+\s+(\w+)/)?.[1];
    return !all.has(type) || models.has(type);
  }).join("\n"));
const used = new Set(selected.join("\n").match(/\w+/g));
// Match the ordinary workspace query strategy. Relation joins remain available
// for the separate meeting and capacity experiments.
const features = workspace && process.env.SCE_CAPACITY_TRIAL !== "1"
  ? "" : '  previewFeatures = ["relationJoins"]\n';
const schema = [
  ...blocks.filter(b => b[1] === "generator" || b[1] === "datasource" ||
    (b[1] === "enum" && used.has(b[2]))).map(([block]) =>
      block.replace("generator client {", 'generator client {\n' + features + '  output = "../node_modules/sce-meeting-reader"')),
  ...selected,
].join("\n\n");
assert(schema.includes('output = "../node_modules/sce-meeting-reader"'));
mkdirSync("generated", { recursive: true });
writeFileSync("generated/meeting-reader.prisma", schema);
execFileSync(process.execPath, ["node_modules/prisma/build/index.js", "generate", "--schema", "generated/meeting-reader.prisma"], {
  stdio: "inherit",
});
const meta = require("sce-meeting-reader").Prisma.dmmf.datamodel.models;
assert.equal(meta.length, models.size);
for (const [name, relations] of Object.entries({
  Registration: ["tenant", "assignedToUser", "person", "duplicateIgnoredBy", "targetGroup"],
  TeamSeason: ["team", "season"],
  ...(workspace ? {
    Target: ["responsiblePerson", "metrics", "initiativeTargetLinks", "taskRanks"],
    ClubStrategy: ["orgUnitAssignments", "focusTargets"],
    ClubStrategyFocusTarget: ["target"],
    Task: ["assignees", "accessGrants", "orgUnit"],
    TaskAccessGrant: ["orgUnit"],
  } : {}),
})) {
  const fields = meta.find(model => model.name === name).fields;
  for (const relation of relations) assert(fields.some(field => field.name === relation), name + "." + relation);
}
if (workspace) {
  const canonical = require("@prisma/client").Prisma.dmmf.datamodel.models;
  const omitted = new Set(canonical.filter(model => models.has(model.name))
    .flatMap(model => model.fields.filter(field => field.kind === "object" && !models.has(field.type))
      .map(field => field.name)));
  writeFileSync("generated/reader-exclusions.js",
    "export const omittedRelations = new Set(" + JSON.stringify([...omitted].sort()) + ");\n");
  const columns = model => model.fields.filter(f => f.kind !== "object").map(f =>
    [f.name, f.type, f.isList, f.isRequired, f.dbName]);
  for (const model of meta) {
    const original = canonical.find(row => row.name === model.name);
    assert(original, model.name);
    assert.deepEqual(columns(model), columns(original), model.name + " column mismatch");
  }
}
console.log("Meeting reader models", meta.length, "of", all.size);
