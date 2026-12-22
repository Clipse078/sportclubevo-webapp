/**
 * Release-specific STAGE gate for the single approved nullable column.
 * No migration in previews, local builds or the live production project.
 */
import { Client } from "pg";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { assertOperationalMutationAllowed } from "@/lib/server/operational-database-guard";
import { resolvePrismaCliPath } from "@/lib/server/prisma-cli";

async function run() {
  const env = process.env;
  if (env.VERCEL_ENV !== "production" || env.VERCEL_GIT_COMMIT_REF !== "STAGE") return;
  const stageRelease = env.VERCEL_PROJECT_ID === "prj_uZ3KZdQEakdAPuowIoG2QABgWB1G" &&
    env.APP_ENV === "stage" && env.VERCEL_GIT_REPO_SLUG === "sportclubevo-webapp";
  const databaseUrl = env.DATABASE_URL;
  if (!stageRelease || !databaseUrl) throw new Error("Unverified STAGE deployment target");
  const name = "20261222220000_person_nationality";
  assertOperationalMutationAllowed({
    operationId: name, databaseUrl, explicitIntent: stageRelease,
    allowedRemoteEnvironments: ["stage"], operationSpecificAuthorization: stageRelease,
  });
  const db = new Client({ connectionString: databaseUrl, connectionTimeoutMillis: 10000 });
  await db.connect();
  try {
    const check = async () => (await db.query(`SELECT EXISTS (
      SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='Person'
      AND column_name='nationality' AND is_nullable='YES' AND data_type='character varying'
      AND character_maximum_length=80) AS ready`)).rows[0].ready;
    const recorded = await db.query('SELECT finished_at FROM public._prisma_migrations WHERE migration_name=$1 AND rolled_back_at IS NULL', [name]);
    if (recorded.rowCount) {
      if (!recorded.rows[0].finished_at || !(await check())) throw new Error("Inconsistent nationality migration");
      return;
    }
    const sql = readFileSync("prisma/migrations/" + name + "/migration.sql", "utf8");
    if (sql.split("\n").filter(l => !l.startsWith("--")).join("").trim() !==
      'ALTER TABLE "Person" ADD COLUMN IF NOT EXISTS "nationality" VARCHAR(80);') throw new Error("Unexpected migration");
    await db.query("BEGIN");
    await db.query("SET LOCAL search_path = public");
    await db.query("SET LOCAL lock_timeout = '3s'");
    await db.query('SELECT "gender" FROM "Person" LIMIT 0');
    await db.query(sql);
    if (!(await check())) throw new Error("Missing nationality column");
    await db.query("COMMIT");
    // Record just this migration, never deploy unrelated pending changes.
    execFileSync(process.execPath,[resolvePrismaCliPath(),"migrate","resolve","--applied",name],{
      env:{...env,DATABASE_URL:databaseUrl,DIRECT_URL:databaseUrl},stdio:"pipe",
    });
    console.log("Verified STAGE person nationality migration");
  } finally {
    await db.end();
  }
}
run().catch(() => { console.error("STAGE nationality migration could not be verified"); process.exitCode=1; });
