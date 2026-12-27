// Offline, read-only evidence comparator. No database connection, DDL,
// migration resolution, or release authority. Use an independently verified
// environment, transaction and catalog check before any hosted operation.
import { createHash } from 'node:crypto';
import { lstatSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const NAME = /^\d{14}_[a-zA-Z0-9_]+$/;
// Two frozen historic names already exist in the canonical chain; do not
// rename or recreate them to fit the current convention.
const LEGACY_NAMES = new Set(['202606071134460000_add_website_pages','20260418-194927_deployment_catchup']);
const validName = name => typeof name === 'string' && (NAME.test(name) || LEGACY_NAMES.has(name));
const HASH = /^[a-f0-9]{64}$/;

export const migrationLedgerReadOnlySql = `SELECT migration_name, checksum,
  finished_at IS NOT NULL AS finished, rolled_back_at IS NOT NULL AS rolled_back,
  applied_steps_count FROM public._prisma_migrations ORDER BY migration_name`;

export function canonicalMigrationManifest(directory) {
  return readdirSync(directory, { withFileTypes: true })
    .filter(entry => !(entry.name === 'migration_lock.toml' && entry.isFile()))
    .map(entry => {
      if (!entry.isDirectory() || !validName(entry.name)) throw new Error('Unrecognised migration directory');
      const sql = join(directory, entry.name, 'migration.sql');
      if (!lstatSync(sql).isFile()) throw new Error('Invalid migration file');
      return { migration_name: entry.name, checksum: createHash('sha256')
        .update(readFileSync(sql)).digest('hex') };
    }).sort((a,b) => a.migration_name.localeCompare(b.migration_name));
}

// Accept connector projections only, not a dump of _prisma_migrations (logs,
// internal IDs and timestamps are not needed). The count and truncation flag
// must come from the same read-only result, not from manual reconstruction.
export function auditMigrationLedger(canonical, result) {
  if (!Array.isArray(canonical) || canonical.length === 0 ||
      canonical.some(r => !r || !validName(r.migration_name) || typeof r.checksum !== 'string' || !HASH.test(r.checksum)) ||
      new Set(canonical.map(r => r.migration_name)).size !== canonical.length) {
    throw new Error('Invalid canonical migration manifest');
  }
  if (!result || result.truncated !== false || !Array.isArray(result.rows) ||
      !Number.isSafeInteger(result.totalRowCount) || result.totalRowCount !== result.rows.length) {
    throw new Error('Incomplete migration ledger evidence');
  }
  const expected = new Map(canonical.map(r => [r.migration_name,r.checksum]));
  const good = new Map();
  const issues = [];
  const historicalChecksumDifferences = new Map();
  let rolledBack = 0;
  for (const r of result.rows) {
    if (!r || Object.keys(r).sort().join(',') !== 'applied_steps_count,checksum,finished,migration_name,rolled_back' ||
        !validName(r.migration_name) ||
        typeof r.checksum !== 'string' || !HASH.test(r.checksum) ||
        typeof r.finished !== 'boolean' || typeof r.rolled_back !== 'boolean' ||
        !Number.isSafeInteger(r.applied_steps_count) || r.applied_steps_count < 0) {
      throw new Error('Invalid or non-minimal migration ledger projection');
    }
    const name = r.migration_name;
    if (!expected.has(name)) issues.push({name, kind:'UNKNOWN_MIGRATION'});
    if (r.rolled_back) {
      rolledBack++;
      if (r.finished) issues.push({name,kind:'AMBIGUOUS_HISTORY'});
      // Failed and rolled-back attempts may predate the final canonical SQL.
      // Record those separately; do not treat them as applied checksum drift,
      // silently accept them, or advise replay. Review each historical digest.
      if (expected.has(name) && expected.get(name) !== r.checksum) {
        const key = name + ':' + r.checksum;
        const prior = historicalChecksumDifferences.get(key);
        historicalChecksumDifferences.set(key,{name,checksum:r.checksum,count:(prior?.count ?? 0)+1});
      }
      continue;
    }
    if (expected.has(name) && expected.get(name) !== r.checksum) issues.push({name,kind:'CHECKSUM_MISMATCH'});
    if (!r.finished) { issues.push({name,kind:'UNFINISHED'}); continue; }
    if (r.applied_steps_count !== 1) issues.push({name,kind:'UNEXPECTED_STEPS'});
    good.set(name,(good.get(name) ?? 0)+1);
  }
  for (const [name,count] of good) {
    if (count !== 1) issues.push({name,kind:'DUPLICATE_SUCCESS'});
  }
  for (const name of expected.keys()) {
    if (!good.has(name)) issues.push({name,kind:'MISSING_SUCCESS'});
  }
  const historicalReview = [...historicalChecksumDifferences.values()];
  return { canonicalCount: expected.size, successfulRows: [...good.values()].reduce((sum,n)=>sum+n,0),
    rolledBack, issues, historicalReview, successfulLedgerExact:issues.length===0,
    ledgerExact:issues.length===0 && historicalReview.length===0 };
}
