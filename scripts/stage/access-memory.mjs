// Opt-in, disposable database for the access tests. No network listener or app config.
import { execFileSync } from "node:child_process";
import { readFileSync, mkdtempSync, readdirSync, rmdirSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { Duplex } from "node:stream";
import { PGlite } from "@electric-sql/pglite";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";

// Follow the capacity rehearsal's schema-only diff, with no dotenv or Prisma project config.
function applicationSchema() {
  const engines = resolve("node_modules/@prisma/engines");
  const binaries = readdirSync(engines).filter(file => file.startsWith("schema-engine-"));
  if (binaries.length !== 1) throw new Error("Expected one installed Prisma schema engine");
  const cwd = mkdtempSync(join(tmpdir(), "sce-access-"));
  const config = join(cwd, "empty.config.ts");
  try {
    writeFileSync(config, 'export default {datasource:{url:"postgresql://127.0.0.1:1/unused"}};');
    return execFileSync(process.execPath, [
      resolve("node_modules/prisma/build/index.js"), "migrate", "diff", "--config", config,
      "--from-empty", "--to-schema", resolve("prisma/schema.prisma"), "--script",
    ], {
      cwd, timeout: 30_000, encoding: "utf8", maxBuffer: 8 * 1024 * 1024,
      env: {
        PATH: process.env.PATH, SystemRoot: process.env.SystemRoot,
        CHECKPOINT_DISABLE: "1", PRISMA_HIDE_UPDATE_MESSAGE: "1",
        PRISMA_SCHEMA_ENGINE_BINARY: join(engines, binaries[0]),
      },
    });
  } finally {
    try { unlinkSync(config); } finally { rmdirSync(cwd); }
  }
}

// One local protocol stream. Concurrent requests share a single Postgres session,
// so these tests can check stale submissions but cannot prove SSI under load.
function streamFor(memory) {
  return Object.assign(new Duplex({
    read() {},
    write(chunk, _encoding, done) {
      // A pg client terminating must not terminate the in-memory server.
      if (chunk[0] === 0x58) return done();
      memory.execProtocolRaw(chunk).then(bytes => {
        if (bytes.length) this.push(Buffer.from(bytes));
        done();
      }, done);
    },
    final(done) { this.push(null); done(); },
  }), {
    connect() { queueMicrotask(() => this.emit("connect")); },
    setNoDelay() {}, setKeepAlive() {}, ref() {}, unref() {},
  });
}

export async function accessDatabase({ temporaryReads = false } = {}) {
  const schema = applicationSchema();
  const memory = await PGlite.create("memory://");
  try {
    await memory.exec(schema);
    if (temporaryReads) {
      await memory.exec(readFileSync(new URL("./temporary-access.rehearsal.sql", import.meta.url), "utf8"));
    }
    // Prisma schema diff does not include the hand-written partial unique indexes.
    await memory.exec(`
      CREATE UNIQUE INDEX IF NOT EXISTS "UserRole_userId_roleId_no_scope_key"
        ON "UserRole" ("userId","roleId") WHERE "orgUnitId" IS NULL;
      CREATE UNIQUE INDEX IF NOT EXISTS "UserRole_userId_roleId_scoped_key"
        ON "UserRole" ("userId","roleId","orgUnitId") WHERE "orgUnitId" IS NOT NULL;
    `);
    const db = new PrismaClient({ adapter: new PrismaPg({
      stream: () => streamFor(memory), max: 1, host: "access.invalid", port: 1,
      database: "postgres", user: "postgres", ssl: false, connectionTimeoutMillis: 3000,
    }) });
    return {
      db,
      async close() {
        try { await db.$disconnect(); } finally { await memory.close(); }
      },
    };
  } catch (error) {
    await memory.close();
    throw error;
  }
}
