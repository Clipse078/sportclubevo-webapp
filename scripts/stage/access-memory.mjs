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
function applicationSchema({ primaryMigration = false, membershipTariffMigration = false } = {}) {
  const engines = resolve("node_modules/@prisma/engines");
  const binaries = readdirSync(engines).filter(file => file.startsWith("schema-engine-"));
  if (binaries.length !== 1) throw new Error("Expected one installed Prisma schema engine");
  const cwd = mkdtempSync(join(tmpdir(), "sce-access-"));
  const config = join(cwd, "empty.config.ts");
  let schemaPath = resolve("prisma/schema.prisma");
  const rehearsalSchema = join(cwd, "pre-primary.prisma");
  try {
    if (primaryMigration || membershipTariffMigration) {
      // Simulate exactly the pre-additive-migration schema, only in this temporary
      // local schema file. Apply the actual migration below to disposable memory.
      let text = readFileSync(schemaPath, "utf8");
      for (const line of primaryMigration ? [
        '  @@unique([id, seasonId], map: "TeamSeason_id_seasonId_key")',
        '  rosterPrimarySeasonId String?     @ignore',
        '  @@unique([personId, rosterPrimarySeasonId], map: "PlayerSquadMember_personId_rosterPrimarySeasonId_key")',
      ] : []) {
        if (text.split(line).length !== 2) throw new Error("Primary rehearsal schema changed");
        text = text.replace(line, "");
      }
      if (membershipTariffMigration) {
        const model = text.match(/\/\/\/ Effective-dated contribution configuration, not a charge or entitlement\.\nmodel MembershipTariffLink \{[\s\S]*?\n\}\n/);
        if (!model || text.split(model[0]).length !== 2) throw new Error("Membership tariff rehearsal schema changed");
        text = text.replace(model[0], "");
        for (const line of ["  tariffLinks MembershipTariffLink[]\n", "  membershipTariffLinks MembershipTariffLink[]\n"]) {
          if (text.split(line).length !== 2) throw new Error("Membership tariff rehearsal relation changed");
          text = text.replace(line, "");
        }
      }
      writeFileSync(rehearsalSchema, text);
      schemaPath = rehearsalSchema;
    }
    writeFileSync(config, 'export default {datasource:{url:"postgresql://127.0.0.1:1/unused"}};');
    return execFileSync(process.execPath, [
      resolve("node_modules/prisma/build/index.js"), "migrate", "diff", "--config", config,
      "--from-empty", "--to-schema", schemaPath, "--script",
    ], {
      cwd, timeout: 30_000, encoding: "utf8", maxBuffer: 8 * 1024 * 1024,
      env: {
        PATH: process.env.PATH, SystemRoot: process.env.SystemRoot,
        CHECKPOINT_DISABLE: "1", PRISMA_HIDE_UPDATE_MESSAGE: "1",
        PRISMA_SCHEMA_ENGINE_BINARY: join(engines, binaries[0]),
      },
    });
  } finally {
    try {
      if ((primaryMigration || membershipTariffMigration) && readdirSync(cwd).includes("pre-primary.prisma")) unlinkSync(rehearsalSchema);
      if (readdirSync(cwd).includes("empty.config.ts")) unlinkSync(config);
    } finally { rmdirSync(cwd); }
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

/** @param {{temporaryReads?: boolean, primaryMigration?: boolean, membershipTariffMigration?: boolean, beforeMembershipTariffMigration?: (memory: PGlite) => Promise<void>}} options */
export async function accessDatabase({ temporaryReads = false, primaryMigration = false, membershipTariffMigration = false, beforeMembershipTariffMigration = undefined } = {}) {
  const schema = applicationSchema({ primaryMigration, membershipTariffMigration });
  const memory = await PGlite.create("memory://");
  try {
    await memory.exec(schema);
    if (primaryMigration) {
      await memory.exec(readFileSync(new URL("../../prisma/migrations/20261226131500_roster_primary_team/migration.sql", import.meta.url), "utf8"));
    }
    if (membershipTariffMigration) {
      if (beforeMembershipTariffMigration) await beforeMembershipTariffMigration(memory);
      await memory.exec(readFileSync(new URL("../../prisma/migrations/20261228012700_membership_tariff_links/migration.sql", import.meta.url), "utf8"));
    }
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

/** Replay checked-in migration SQL into a disposable, network-free database.
 * Unlike the schema-only fixture, this preserves SQL triggers and checks.
 * A single pg protocol stream is not a concurrent PostgreSQL load test.
 */
export async function accessMigratedDatabase() {
  const memory = await PGlite.create("memory://");
  try {
    const migrations = new URL("../../prisma/migrations/", import.meta.url);
    let applied = 0;
    for (const name of readdirSync(migrations).sort()) {
      let sql;
      try { sql = readFileSync(new URL(name + "/migration.sql", migrations), "utf8"); }
      catch (error) {
        if (error.code === "ENOENT" || error.code === "ENOTDIR") continue;
        throw error;
      }
      // Commit enum additions before dependent expressions in the next chunk.
      for (const part of sql.split(/(^ALTER TYPE [^;\n]*ADD VALUE[^;\n]*;)/gmi)) {
        if (part.trim()) await memory.exec(part);
      }
      applied++;
    }
    const db = new PrismaClient({ adapter: new PrismaPg({
      stream: () => streamFor(memory), max: 1, host: "access.invalid", port: 1,
      database: "postgres", user: "postgres", ssl: false, connectionTimeoutMillis: 3000,
    }) });
    return { db, applied, async close() {
      try { await db.$disconnect(); } finally { await memory.close(); }
    } };
  } catch (error) {
    await memory.close();
    throw error;
  }
}
