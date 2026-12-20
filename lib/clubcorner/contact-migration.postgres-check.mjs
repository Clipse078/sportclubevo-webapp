import {test} from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import pg from "pg";
const raw=process.env.CLUBCORNER_TEST_DATABASE_URL;if(!raw)throw Error("Explicit disposable database required");
const url=new URL(raw);if(!["127.0.0.1","localhost"].includes(url.hostname)||url.pathname!=="/clubcorner_test")throw Error("Local clubcorner_test only");
test("contact snapshot migration executes with tenant composite FK and rolls back its schema exercise",async()=>{
 const sql=new pg.Client({connectionString:raw});await sql.connect();
 try{
  await sql.query("BEGIN");
  await sql.query('DROP TABLE "ClubcornerContactReviewSnapshot"');
  await sql.query('DROP TABLE "PersonImportContactSnapshot"');
  await sql.query('ALTER TABLE "ClubcornerImportRun" DROP COLUMN "summaryJson"');
  const migration=await readFile(new URL("../../prisma/migrations/20261214193000_member_import_contact_snapshots/migration.sql",import.meta.url),"utf8");
  await sql.query(migration);
  const columns=await sql.query("SELECT column_name FROM information_schema.columns WHERE table_name='PersonImportContactSnapshot'");
  assert.ok(columns.rows.some(row=>row.column_name==="sourceRecordKind"));
  const fks=await sql.query("SELECT conkey FROM pg_constraint WHERE conrelid='\"PersonImportContactSnapshot\"'::regclass AND contype='f'");
  assert.ok(fks.rows.some(row=>JSON.stringify(row.conkey)===JSON.stringify([2,3])));
  const indexes=await sql.query("SELECT indexname FROM pg_indexes WHERE tablename='PersonImportContactSnapshot'");
  assert.ok(indexes.rows.some(row=>row.indexname==="PersonImportContactSnapshot_source_fingerprint_key"));
 }finally{await sql.query("ROLLBACK");await sql.end();}
});
