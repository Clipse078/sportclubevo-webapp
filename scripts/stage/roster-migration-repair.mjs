// Guarded operator plan for exactly the two immutable additive roster migrations.
// No network I/O and no migration replay; use one bounded transaction only.
import { createHash, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
const read = path => readFileSync(new URL(path,import.meta.url),'utf8');
const readiness = read('./roster-migration-readiness.sql').trim().replace(/;$/,'');
const expected = [
 ['20261226112100_private_roster_plan_drafts','4513687706f9e4791d33bc50e3cc83640f249688bf5d91755446a19711839102'],
 ['20261226131500_roster_primary_team','07723b5235045ca703ee3522b573f956c0e78c26a899f0a763f661a6103cf942'],
];
const assertState = state => `DO $roster$ BEGIN IF (SELECT count(*) FROM (${readiness}) r WHERE finding='${state}') <> 2 THEN RAISE EXCEPTION 'Roster migration readiness failed'; END IF; END $roster$`;
function ddl(sql) {
  // Both checksum-pinned files only use ordinary statement terminators and
  // one $$-quoted function body. Preserve the latter verbatim.
  const out=[]; let current='',quoted=false;
  for(let i=0;i<sql.length;i++) {
    if(sql.slice(i,i+2)==='$$'){quoted=!quoted;current+='$$';i++;continue;}
    if(sql[i]===';'&&!quoted){if(current.trim())out.push(current.trim());current='';}else current+=sql[i];
  }
  if(quoted||current.trim())throw new Error('Unexpected roster migration structure');
  return out.filter(s=>s!=='BEGIN'&&s!=='COMMIT');
}
export function rosterMigrationRepairPlan() {
  const plan=["SET LOCAL lock_timeout = '3s'", "SET LOCAL statement_timeout = '20s'", 'SET LOCAL search_path = public, pg_catalog', 'LOCK TABLE public._prisma_migrations IN SHARE ROW EXCLUSIVE MODE',assertState('ABSENT_CHECK_PREREQUISITES')];
  for(const [name,hash] of expected) {
    const sql=read(`../../prisma/migrations/${name}/migration.sql`);
    if(createHash('sha256').update(sql).digest('hex')!==hash)throw new Error('Unexpected roster migration checksum');
    plan.push(...ddl(sql),`INSERT INTO public._prisma_migrations (id,checksum,started_at,finished_at,migration_name,applied_steps_count) VALUES ('${randomUUID()}','${hash}',transaction_timestamp(),clock_timestamp(),'${name}',1)`);
  }
  plan.push(assertState('PRESENT_CHECK_DEFINITION'),readiness);
  return plan;
}
