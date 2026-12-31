// Run from the repository root. Never load project environment files or accept a database URL.
// Keep the documented synchronous CLI entrypoint; built-ins are available
// directly in the project's Node 24 runtime without CommonJS require calls.
const { spawnSync, execFileSync } = process.getBuiltinModule("node:child_process");
const fs = process.getBuiltinModule("node:fs");
const path = process.getBuiltinModule("node:path");
const os = process.getBuiltinModule("node:os");
const args = process.argv.slice(2);
if (process.env.VERCEL || process.env.NODE_ENV === "production" ||
    args.some(arg => !["--continuous", "--skew", "--cold"].includes(arg))) {
  throw new Error("Local QA only. Supported options are --continuous --skew --cold");
}
const env = Object.fromEntries(Object.entries(process.env).filter(([k]) =>
  /^(SystemRoot|TEMP|TMP|LOCALAPPDATA|APPDATA|USERPROFILE|PATH|COMSPEC)$/i.test(k)));
const engines = path.resolve("node_modules/@prisma/engines");
const binaries = fs.readdirSync(engines).filter(name => /^schema-engine-/.test(name));
if (binaries.length !== 1) throw new Error("Expected one local Prisma schema engine");
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sce-memory-"));
const config = path.join(dir, "empty.config.ts");
const sql = path.join(dir, "schema.sql");
try {
  fs.writeFileSync(config, 'export default {datasource:{url:"postgresql://127.0.0.1:1/unused"}};');
  execFileSync(process.execPath, [path.resolve("node_modules/prisma/build/index.js"),
    "migrate", "diff", "--config", config, "--from-empty", "--to-schema",
    path.resolve("prisma/schema.prisma"), "--script", "--output", sql], {
    env: {...env, CHECKPOINT_DISABLE:"1", PRISMA_HIDE_UPDATE_MESSAGE:"1",
      PRISMA_SCHEMA_ENGINE_BINARY:path.join(engines, binaries[0])},
    cwd:dir, windowsHide:true, stdio:"inherit", timeout:30000
  });
  const result = spawnSync(process.execPath, ["node_modules/tsx/dist/cli.mjs",
    "--tsconfig", "scripts/qa/capacity/tsconfig.json", "scripts/qa/capacity/memory-worker.mjs",
    "--isolated-qa", ...args], {
    env:{...env, SCE_MEMORY_SCHEMA:sql}, windowsHide:true, stdio:"inherit", timeout:150000
  });
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
} finally {
  for (const file of [config, sql]) if (fs.existsSync(file)) fs.unlinkSync(file);
  fs.rmdirSync(dir);
}
