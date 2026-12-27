// Explicit operator plan; importing this module does NOT connect or mutate.
// Apply only after read-only diagnostic reports both migrations wholly absent on
// the approved isolated STAGE endpoint. Executing this plan on any other DB fails.
import { createHash, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';

const expected = [
  ['20261224173000_development_order','7f7c1951cdde9a876cc6725a80d0298f1abe71cccfd399da1d17aba93d779cf3'],
  ['20261225064000_development_priorities','86ed8adbf1d9e1412779b9888ed632a489a117891917c76c82903269a97f4148'],
];
const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const diagnostic = read('./development-migration-readiness.sql').trim().replace(/;$/, '');
function assertion(state) {
  return `DO $stage_repair$ BEGIN
    IF (SELECT count(*) FROM (${diagnostic}) readiness WHERE result = '${state}') <> 2 THEN
      RAISE EXCEPTION 'STAGE development migration readiness check failed';
    END IF;
  END $stage_repair$`;
}
// Run these statements together in ONE transaction, never one at a time. The
// migration ledger is locked and written only alongside actual successful DDL.
// Do not use this to mark pre-existing manually applied objects as migrated.
export function developmentMigrationRepairPlan() {
  const statements = ["SET LOCAL lock_timeout = '3s'", "SET LOCAL statement_timeout = '15s'", 'SET LOCAL search_path = public, pg_catalog',
    'LOCK TABLE public._prisma_migrations IN SHARE ROW EXCLUSIVE MODE', assertion('ABSENT_CHECK_PREREQUISITES')];
  for (const [name, digest] of expected) {
    const sql = read(`../../prisma/migrations/${name}/migration.sql`);
    if (createHash('sha256').update(sql).digest('hex') !== digest) throw new Error('Unexpected migration checksum');
    // These two immutable migrations contain only simple DDL statements.
    statements.push(...sql.split(';').map(s => s.trim()).filter(Boolean));
    statements.push(`INSERT INTO public._prisma_migrations (id,checksum,started_at,finished_at,migration_name,applied_steps_count)
      VALUES ('${randomUUID()}','${digest}',transaction_timestamp(),clock_timestamp(),'${name}',1)`);
  }
  statements.push(assertion('PRESENT_CHECK_DEFINITION'));
  return statements;
}
