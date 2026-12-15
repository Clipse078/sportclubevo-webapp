// Disposable Preview builds only. Resolve the driver and adapter together so
// Prisma recognises the externally managed pool and never creates a second one.
import { buildSync } from "esbuild";
import { mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import assert from "node:assert/strict";

const env = process.env;
assert(env.VERCEL_ENV === "preview" && env.SCE_CAPACITY_TRIAL === "1" &&
  env.SCE_MEETING_READER === "1" && env.SCE_DATA_ENVIRONMENT === "PREVIEW" &&
  env.SCE_ISOLATED_PREVIEW_FINGERPRINT &&
  env.SCE_ISOLATED_PREVIEW_FINGERPRINT === env.SCE_DATA_DATABASE_FINGERPRINT,
  "Requires isolated QA build");
const name = "sce-preview-driver";
const dir = "node_modules/" + name;
mkdirSync(dir, { recursive: true });
writeFileSync(dir + "/package.json", JSON.stringify({ name, private: true, main: "index.cjs" }));
buildSync({
  stdin: {
    contents: 'exports.Pool = require("pg").Pool; exports.PrismaPg = require("@prisma/adapter-pg").PrismaPg;',
    resolveDir: process.cwd(),
  },
  outfile: dir + "/index.cjs",
  platform: "node",
  format: "cjs",
  bundle: true,
  external: ["pg-native", "cloudflare:sockets"],
});
const { Pool, PrismaPg } = createRequire(import.meta.url)(name);
const pool = new Pool({ max: 1 });
assert.equal(new PrismaPg(pool).externalPool, pool, "Adapter must reuse the bounded pool");
assert.equal(pool.totalCount, 0);
await pool.end();
