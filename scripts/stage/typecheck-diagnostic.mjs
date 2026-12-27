// Local diagnostic helper only. Never substitutes for the unchanged complete build.
// Each checked-in root selected by tsconfig.build.json appears in a diagnostic
// partition. Global scripts and declarations/augmentations are shared; import
// dependencies are resolved by TypeScript with the original strict options.
import { readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { dirname, join, relative, resolve, sep } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import ts from "typescript";

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const display = (root, file) => relative(root, file).split(sep).join("/");

export function createDiagnosticPlan(configPath, maxRoots = 80) {
  if (!Number.isSafeInteger(maxRoots) || maxRoots < 1 || maxRoots > 200) throw new Error("Invalid partition size");
  const config = resolve(configPath), root = dirname(config);
  const read = ts.readConfigFile(config, ts.sys.readFile);
  if (read.error) throw new Error(ts.flattenDiagnosticMessageText(read.error.messageText, "\n"));
  const parsed = ts.parseJsonConfigFileContent(read.config, ts.sys, root, undefined, config);
  if (parsed.errors.length) throw new Error(parsed.errors.map(d => ts.flattenDiagnosticMessageText(d.messageText, "\n")).join("\n"));
  if (!parsed.options.strict || parsed.options.noCheck || !parsed.options.noEmit)
    throw new Error("Diagnostic requires the original strict, noEmit build config");
  const files = [...new Set(parsed.fileNames.map(f => resolve(f)))].sort();
  const common = [], groups = new Map();
  for (const file of files) {
    const source = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, false);
    const isShared = source.isDeclarationFile || !ts.isExternalModule(source) ||
      source.statements.some(n => ts.isModuleDeclaration(n) &&
        ((n.flags & ts.NodeFlags.GlobalAugmentation) || ts.isStringLiteral(n.name)));
    if (isShared) { common.push(file); continue; }
    const name = display(root, file);
    const parts = name.split("/");
    // Keep related leaf modules together, but bound the count. Next-generated
    // route validators are their own diagnostic group, including all imports.
    const group = ["app", "lib", "components", "scripts", ".next"].includes(parts[0]) && parts.length > 2
      ? parts.slice(0, 2).join("/") : parts[0];
    if (!groups.has(group)) groups.set(group, []);
    groups.get(group).push(file);
  }
  const shards = [];
  for (const [group, roots] of groups) {
    for (let i = 0; i < roots.length; i += maxRoots) {
      shards.push({ id: group + ":" + (i / maxRoots + 1), roots: roots.slice(i, i + maxRoots) });
    }
  }
  if (!shards.length && common.length) shards.push({ id: "global:1", roots: [] });
  const assigned = [...common, ...shards.flatMap(s => s.roots)].sort();
  if (JSON.stringify(assigned) !== JSON.stringify(files)) throw new Error("Incomplete or overlapping root partition");
  return { config, root, common, shards, totalRoots: files.length };
}

export function diagnosticConfig(plan, id) {
  const shard = plan.shards.find(s => s.id === id);
  if (!shard) throw new Error("Unknown diagnostic partition");
  // Absolute paths preserve original config-relative aliases. Create the
  // disposable config beside the original to preserve implicit @types discovery.
  // Nothing removes transitive
  // imports or changes strictness, types, module resolution or skipLibCheck.
  return {
    extends: plan.config,
    compilerOptions: { incremental: false, noEmit: true },
    files: [...plan.common, ...shard.roots],
    include: [],
    exclude: [],
  };
}

function main(args) {
  const plan = createDiagnosticPlan(join(repo, "tsconfig.build.json"));
  if (args.length === 0 || args[0] === "--list") {
    console.log(JSON.stringify({
      total: plan.totalRoots,
      shared: plan.common.length,
      partitions: plan.shards.map(s => ({ id: s.id, roots: s.roots.length })),
      warning: "Diagnostic coverage only; full TypeScript and Next build still required.",
    }, null, 2));
    return;
  }
  if (args.length !== 2 || args[0] !== "--run") throw new Error("Usage: --list | --run <partition-id>");
  const cfg = diagnosticConfig(plan, args[1]);
  const configFile = join(repo, ".sce-type-diagnostic-" + randomUUID() + ".json");
  writeFileSync(configFile, JSON.stringify(cfg), {flag:"wx"});
  try {
    const result = spawnSync(process.execPath, [
      "--max-old-space-size=7000", "--max-semi-space-size=4", "--optimize-for-size",
      join(repo, "node_modules/typescript/bin/tsc"), "-p", configFile, "--extendedDiagnostics",
    ], { cwd: repo, stdio: "inherit", timeout: 420_000 });
    if (result.error) console.error(result.error.message);
    console.log(`Partition ${args[1]}: ${cfg.files.length} shared + selected roots; ${result.status ?? result.signal ?? "failed"}. Not full build acceptance.`);
    process.exitCode = result.status ?? 1;
  } finally { unlinkSync(configFile); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) main(process.argv.slice(2));
