// Node 24. See scripts/stage/OFFLINE.md for the disposable setup.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import test from "node:test";

const { PGlite } = createRequire(import.meta.url)("@electric-sql/pglite");
const read = path => readFileSync(new URL(path, import.meta.url), "utf8");
const readiness = read("./org-hub-readiness.sql");
const race = read("./approval-atomicity.sql");
const seeds = [
  execFileSync(process.execPath, [
    "--disable-warning=MODULE_TYPELESS_PACKAGE_JSON",
    fileURLToPath(new URL("./discipline-fixtures.mjs", import.meta.url)),
  ], { encoding: "utf8", env: {} }),
  ...["inventory", "template", "request"].map(name => read(`./${name}-fixtures.sql`)),
];

// Only the columns needed by these scripts. No session, persistent directory,
// connection string, production schema dump, authentication data or real users.
const dependencies = `
  CREATE TABLE "SponsorOrganisation"(id text PRIMARY KEY);
  CREATE TABLE "Season"(id text PRIMARY KEY);
  CREATE TABLE "Tenant"(id text PRIMARY KEY, key text, status text);
  CREATE TABLE "User"(id text PRIMARY KEY, "isActive" boolean);
  CREATE TABLE "TenantMembership"("tenantId" text, "userId" text, "isActive" boolean);
  CREATE TABLE "Role"(id text, key text, "tenantId" text, scope text, "isArchived" boolean,
    "isTemplate" boolean, "canAccessVereinsleitung" boolean);
  CREATE TABLE "UserRole"("userId" text, "roleId" text, "tenantId" text, "orgUnitId" text, "scopeMode" text);
  CREATE TABLE "RolePermission"("roleId" text, "permissionId" text);
  CREATE TABLE "Permission"(id text, key text, scope text, "grantableByAdmin" boolean);
  CREATE TABLE "UserPermissionOverride"("tenantId" text, "userId" text, "permissionId" text, effect text);

  INSERT INTO "Tenant" VALUES ('sce-stage-fca','fc-allschwil-stage','ACTIVE'),('other','other','ACTIVE');
  INSERT INTO "User" VALUES ('alpha',true),('beta',true);
  INSERT INTO "TenantMembership" VALUES ('sce-stage-fca','alpha',true),('sce-stage-fca','beta',true);
  INSERT INTO "Role" VALUES ('board','test','sce-stage-fca','TENANT',false,false,true);
  INSERT INTO "UserRole" VALUES ('alpha','board','sce-stage-fca',NULL,NULL);
  INSERT INTO "Permission" SELECT k,k,'TENANT',true FROM unnest(ARRAY[
    'users.manage_memberships','targets.manage','sponsoring.manage','teams.view','org.manage',
    'website.manage','org.view','people.view','communication.zielgruppen.view',
    'communication.club.view','communication.club.send'
  ]) AS t(k);
  INSERT INTO "RolePermission" SELECT 'board',id FROM "Permission";
`;

const migrations = [
  "20261225204000_private_sponsor_documents", "20261225204500_club_operations",
  "20261225210500_discipline_revisions", "20261225211800_operation_templates",
  "20261225212000_org_website_review", "20261225212900_discipline_categories",
];

async function setup(db) {
  await db.exec(dependencies);
  for (const name of migrations) await db.exec(read(`../../prisma/migrations/${name}/migration.sql`));
}

async function blocked(db, code) {
  for (const sql of seeds) await assert.rejects(db.exec(sql), { code });
}

async function scenario(db, sql, check) {
  await db.exec("BEGIN");
  try {
    await db.exec(sql);
    await check();
  } finally {
    await db.exec("ROLLBACK");
  }
}

async function seed(db) {
  for (const sql of seeds) await db.exec(sql);
}

// Compare every value, including timestamps, without logging case contents.
async function snapshot(db) {
  const rows = [];
  for (const table of ["DisciplineRevision", "OperationTemplate", "ClubOperation"]) {
    const result = await db.query(`SELECT to_jsonb(t)::text AS data FROM "${table}" t ORDER BY 1`);
    rows.push(result.rows.map(r => r.data));
  }
  return rows;
}

test("STAGE fixtures and release checks in disposable PostgreSQL", async t => {
  const src = await PGlite.create();
  let data;
  try {
    await setup(src);
    await t.test("wrong database with otherwise matching tenant", async () => {
      await blocked(src, "P0001");
      await assert.rejects(src.exec(race), { code: "P0001" });
      assert.deepEqual((await src.query(readiness)).rows, []);
    });
    await src.exec("CREATE DATABASE sce_acceptance");
    data = await src.dumpDataDir("none");
  } finally {
    await src.close();
  }
  const db = await PGlite.create({ loadDataDir: data, database: "sce_acceptance" });
  t.after(() => db.close());
  await setup(db);
  const report = async () => (await db.query(readiness)).rows;
  const extraReviewer = `INSERT INTO "UserRole" VALUES ('beta','board','sce-stage-fca',NULL,NULL)`;
  const deny = key => `INSERT INTO "UserPermissionOverride" VALUES ('sce-stage-fca','alpha','${key}','DENY')`;

  for (const [description, sql, code] of [
    ["tenant key", `UPDATE "Tenant" SET key='incorrect'`, "P0001"],
    ["tenant ID", `UPDATE "Tenant" SET id='unrelated' WHERE id='sce-stage-fca'`, "P0001"],
    ["disabled tenant", `UPDATE "Tenant" SET status='INACTIVE'`, "P0001"],
    ["inactive account", `UPDATE "User" SET "isActive"=false`, "P0002"],
    ["inactive membership", `UPDATE "TenantMembership" SET "isActive"=false`, "P0002"],
    ["archived role", `UPDATE "Role" SET "isArchived"=true`, "P0002"],
    ["template role", `UPDATE "Role" SET "isTemplate"=true`, "P0002"],
    ["foreign role", `UPDATE "Role" SET "tenantId"='other'`, "P0002"],
    ["different permission", `UPDATE "Permission" SET key='org.view'`, "P0002"],
    ["non-tenant permission", `UPDATE "Permission" SET scope='ORG_UNIT'`, "P0002"],
    ["scoped role", `UPDATE "UserRole" SET "orgUnitId"='team'`, "P0002"],
    ["restricted assignment", `UPDATE "UserRole" SET "scopeMode"='SELECTED'`, "P0002"],
    ["explicit denial", deny("users.manage_memberships"), "P0002"],
    ["ambiguous administrator", extraReviewer, "P0003"],
  ]) {
    await t.test(`all four seeds refuse ${description}`, async () => {
      // Each expected exception aborts its transaction. Test scripts independently.
      for (const sqlSeed of seeds) {
        await scenario(db, sql, async () => {
          if (code === "P0001") assert.deepEqual(await report(), []);
          await assert.rejects(db.exec(sqlSeed), { code });
        });
      }
    });
  }

  await t.test("idempotent fixtures and independent reviewer checks", async () => {
    await seed(db);
    const original = await snapshot(db);
    assert.deepEqual(original.map(rows => rows.length), [31, 3, 12]);
    await seed(db);
    assert(JSON.stringify(original) === JSON.stringify(await snapshot(db)), "seed modified existing data");
    const [initial] = await report();
    assert.deepEqual(Object.keys(initial).filter(key => initial[key] !== true).sort(),
      ["second_admin_candidate", "second_website_candidate"]);
    await scenario(db, extraReviewer, async () => {
      assert(Object.values((await report())[0]).every(value => value === true));
    });
    await db.exec("BEGIN READ ONLY");
    try {
      assert.deepEqual(await report(), [initial]);
    } finally {
      await db.exec("ROLLBACK");
    }
  });

  for (const [description, sql, flags] of [
    ["withdrawn review permission", deny("teams.view"), ["audience_role_candidate", "website_role_candidate"]],
    ["administrator permission denied", deny("users.manage_memberships"), ["initial_case_owner_active"]],
    ["reader added to an older revision",
      `UPDATE "DisciplineRevision" SET body=jsonb_set(body,'{readers}','["alpha","beta"]')
        WHERE id='82b901ae-ef97-423e-ab41-f59646ab13a0' AND revision=1`, ["initial_history_intact"]],
    ["broken timeline",
      `UPDATE "DisciplineRevision" SET revision=93 WHERE id='82b901ae-ef97-423e-ab41-f59646ab13a0' AND revision=3`,
      ["initial_history_intact"]],
    ["exposed case",
      `UPDATE "DisciplineRevision" SET body=jsonb_set(body,'{readers}','["alpha","beta"]')`,
      ["initial_history_intact", "original_case_scope"]],
    ["inventory inconsistency",
      `UPDATE "ClubOperation" SET body=jsonb_set(body,'{stock,repair}','99') WHERE id='demo-inv-01'`,
      ["initial_stock_balance"]],
    ["unexpected stock loan",
      `UPDATE "ClubOperation" SET body=jsonb_set(body,'{stock,loans}','{"team:test":1}') WHERE id='demo-inv-03'`,
      ["initial_stock_balance"]],
    ["invalid stock value",
      `UPDATE "ClubOperation" SET body=jsonb_set(body,'{stock,total}','"invalid"') WHERE id='demo-inv-02'`,
      ["initial_stock_balance"]],
    ["unrelated draft author",
      `UPDATE "ClubOperation" SET actor='beta' WHERE id='demo-request-01'`, ["drafts_untouched"]],
    ["prior acknowledgement",
      `UPDATE "ClubOperation" SET body=jsonb_set(body,'{sheet,acknowledged}','true') WHERE id='demo-request-03'`,
      ["drafts_untouched"]],
    ["wrong template version",
      `UPDATE "ClubOperation" SET body=jsonb_set(body,'{sheet,template,version}','2') WHERE id='demo-request-02'`,
      ["initial_drafts_bound"]],
  ]) {
    await t.test(`readiness catches ${description}`, () => scenario(db, sql, async () => {
      const [result] = await report();
      for (const flag of flags) assert.equal(result[flag], false, flag);
    }));
  }

  await t.test("matching identifiers in another club never count as readiness or block local seeding", async () => {
    // Move only in-memory fixtures inside a rolled-back scenario. Alternate
    // actor IDs would make a missing tenant predicate observable.
    await scenario(db, `
      UPDATE "DisciplineRevision" SET tenant='other',actor='beta';
      UPDATE "ClubOperation" SET tenant='other',actor='beta';
      UPDATE "OperationTemplate" SET tenant='other',actor='beta';
    `, async () => {
      const [empty] = await report();
      for (const flag of ["initial_case_owner_active", "initial_history_intact", "stock_ready",
        "initial_stock_balance", "initial_drafts_bound", "templates_present"]) {
        assert.equal(empty[flag], false, flag);
      }
      await seed(db);
      const [restored] = await report();
      assert.deepEqual(Object.keys(restored).filter(key => restored[key] !== true).sort(),
        ["second_admin_candidate", "second_website_candidate"]);
      for (const [table, expected] of [["DisciplineRevision",31],["ClubOperation",12],["OperationTemplate",3]]) {
        const { rows } = await db.query(`SELECT count(*)::int AS n, bool_and(actor='beta') AS intact
          FROM "${table}" WHERE tenant='other'`);
        assert.deepEqual(rows, [{ n: expected, intact: true }]);
      }
    });
  });

  await t.test("replay preserves later work and never backfills a draft under an obsolete template", () =>
    scenario(db, `
      INSERT INTO "OperationTemplate"(tenant,id,version,definition,actor)
        SELECT tenant,id,2,definition,'alpha' FROM "OperationTemplate";
      UPDATE "ClubOperation" SET id='original-draft' WHERE id='demo-request-03';
      INSERT INTO "ClubOperation"(tenant,kind,id,revision,body,actor,action)
        SELECT tenant,kind,id,2,body,'alpha','counted' FROM "ClubOperation" WHERE kind='stock';
      INSERT INTO "DisciplineRevision"(tenant,id,revision,body,actor,action)
        SELECT tenant,id,revision+1,body,actor,'reviewed' FROM "DisciplineRevision"
        ORDER BY revision DESC LIMIT 1;
    `, async () => {
      const edited = await snapshot(db);
      await seed(db);
      assert(JSON.stringify(edited) === JSON.stringify(await snapshot(db)), "seed changed later work");
    }));

  await t.test("duplicate case revision, duplicate inventory revision and approval replay", async () => {
    for (const table of ["DisciplineRevision", "ClubOperation", "OperationTemplate"]) {
      await assert.rejects(db.exec(`INSERT INTO "${table}" SELECT * FROM "${table}" LIMIT 1`), { code: "23505" });
    }
    await db.exec(race);
    assert.equal((await db.query("SELECT to_regclass('pg_temp.approval_test') AS id")).rows[0].id, null);
  });

  await t.test("sponsor document defaults, digest constraints, duplicate protection and archive", async () => {
    await db.exec(`INSERT INTO "SponsorOrganisation" VALUES ('s1'),('s2')`);
    const insert = (id, sponsor) => db.query(`
      INSERT INTO "SponsorPrivateDocument"(id,tenant,sponsor,title,category,payload,digest,author)
      VALUES ($1,'sce-stage-fca',$2,'Synthetic','Test','12345678','fixture','alpha') RETURNING scan
    `, [id, sponsor]);
    assert.equal((await insert("a","s1")).rows[0].scan, "PENDING");
    await assert.rejects(insert("b","s1"), { code: "23505" });
    await insert("b","s2");
    await assert.rejects(db.exec(`UPDATE "SponsorPrivateDocument" SET scan='CLEAN'`), { code: "23514" });
    await assert.rejects(db.exec(`UPDATE "SponsorPrivateDocument" SET scan='CLEAN',"scannedDigest"='wrong'`),
      { code: "23514" });
    await db.exec(`UPDATE "SponsorPrivateDocument" SET archived=now(),"archivedBy"='alpha' WHERE id='a'`);
    assert.equal((await insert("c","s1")).rows[0].scan, "PENDING");
  });
});
