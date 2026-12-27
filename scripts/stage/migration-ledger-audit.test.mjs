import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { auditMigrationLedger, canonicalMigrationManifest, migrationLedgerReadOnlySql } from './migration-ledger-audit.mjs';

const first='20261226000000_first', second='20261226000100_second';
const checksum = text => createHash('sha256').update(text).digest('hex');
const canonical=[{migration_name:first,checksum:checksum('one')},{migration_name:second,checksum:checksum('two')}];
const row = (entry, extra={}) => ({...entry, finished:true, rolled_back:false, applied_steps_count:1,...extra});
const result = rows => ({rows, totalRowCount:rows.length,truncated:false});
const good = canonical.map(e=>row(e));
const classify = rows => auditMigrationLedger(canonical,result(rows)).issues.map(i=>i.kind);

test('hashes exact files, not normalized SQL, and ignores migration_lock.toml',()=>{
  const dir=mkdtempSync(join(tmpdir(),'sce-ledger-'));
  try {
    mkdirSync(join(dir,first)); writeFileSync(join(dir,first,'migration.sql'),'one\r\n');
    writeFileSync(join(dir,'migration_lock.toml'),'provider="postgresql"');
    assert.deepEqual(canonicalMigrationManifest(dir),[{migration_name:first,checksum:checksum('one\r\n')}]);
    mkdirSync(join(dir,second));
    assert.throws(()=>canonicalMigrationManifest(dir),/ENOENT/);
    mkdirSync(join(dir,'unexpected'));
    assert.throws(()=>canonicalMigrationManifest(dir));
  } finally {rmSync(dir,{recursive:true,force:true});}
});
test('canonical ledger succeeds with two matching historical rolled-back attempts',()=>{
  const rollback=row(canonical[0],{finished:false,rolled_back:true,applied_steps_count:0});
  assert.deepEqual(auditMigrationLedger(canonical,result([...good,rollback,rollback])),
    {canonicalCount:2,successfulRows:2,rolledBack:2,issues:[],historicalReview:[],successfulLedgerExact:true,ledgerExact:true});
});
test('real checked-in history includes frozen legacy names without renaming',()=>{
  const files=canonicalMigrationManifest(fileURLToPath(new URL('../../prisma/migrations',import.meta.url)));
  assert.ok(files.length>=364);
  for(const name of ['202606071134460000_add_website_pages','20260418-194927_deployment_catchup']){
    assert.ok(files.some(r=>r.migration_name===name));
  }
  assert.equal(auditMigrationLedger(files,result(files.map(r=>row(r)))).ledgerExact,true);
});
test('unrecorded and unfinished canonical rows never count as successful',()=>{
  assert.deepEqual(classify([good[0]]),['MISSING_SUCCESS']);
  assert.deepEqual(classify([good[0],row(canonical[1],{finished:false,applied_steps_count:0})]),['UNFINISHED','MISSING_SUCCESS']);
});
test('changed checksum, duplicate and unexpected success all block',()=>{
  assert.deepEqual(classify([...good,row(canonical[0],{checksum:checksum('wrong')})]),['CHECKSUM_MISMATCH','DUPLICATE_SUCCESS']);
  assert.deepEqual(classify([...good,row({migration_name:'20261226000200_extra',checksum:checksum('extra')})]),['UNKNOWN_MIGRATION']);
});
test('unmatched and ambiguous historical rollback, unexpected steps block',()=>{
  assert.deepEqual(classify([...good,row(canonical[0],{rolled_back:true,checksum:checksum('changed')})]),['AMBIGUOUS_HISTORY']);
  assert.deepEqual(classify([good[0],row(canonical[1],{applied_steps_count:0})]),['UNEXPECTED_STEPS']);
});
test('different rolled-back historical digest requires review separately from exact successful history',()=>{
  const rollback=row(canonical[0],{finished:false,rolled_back:true,checksum:checksum('changed'),applied_steps_count:0});
  const report=auditMigrationLedger(canonical,result([...good,rollback,rollback]));
  assert.equal(report.successfulLedgerExact,true);
  assert.equal(report.ledgerExact,false);
  assert.deepEqual(report.historicalReview,[{name:first,checksum:checksum('changed'),count:2}]);
  assert.equal(auditMigrationLedger(canonical,result([good[1],rollback])).successfulLedgerExact,false);
});
test('refuses incomplete, malformed and overbroad evidence',()=>{
  assert.throws(()=>auditMigrationLedger(canonical,{...result(good),truncated:true}),/Incomplete/);
  assert.throws(()=>auditMigrationLedger(canonical,{...result(good),totalRowCount:3}),/Incomplete/);
  assert.throws(()=>auditMigrationLedger(canonical,result([{...good[0],logs:'not allowed'}])),/non-minimal/);
  assert.throws(()=>auditMigrationLedger(canonical,result([{...good[0],finished:'true'}])),/non-minimal/);
  assert.throws(()=>auditMigrationLedger([],result([])),/canonical/);
  assert.throws(()=>auditMigrationLedger([...canonical,canonical[0]],result(good)),/canonical/);
  assert.match(migrationLedgerReadOnlySql,/^SELECT\b/);
  assert.doesNotMatch(migrationLedgerReadOnlySql,/\b(?:UPDATE|INSERT|DELETE|ALTER|DROP|CREATE|logs)\b/i);
});
