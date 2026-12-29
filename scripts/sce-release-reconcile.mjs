#!/usr/bin/env node
/**
 * Read-only release inventory. Compares existing git objects, never creates branches,
 * changes working tree, merges, pushes, closes PRs or deploys. merge-tree can write
 * temporary tree objects, but not refs. Missing refs or conflicts remain unresolved.
 */
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../', import.meta.url));
const ledger = JSON.parse(readFileSync(new URL('../docs/roadmap/SCE-RELEASE-EXECUTION-20261229.json', import.meta.url)));
const git = (...args) => spawnSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
const fail = (message) => { console.error(message); process.exitCode = 1; };
const required = Array.from({ length: 83 }, (_, i) => 'CR' + String(i + 1).padStart(3, '0'));
const ids = ledger.requests.map(r => r.id);
if (ids.length !== required.length || required.some(i => ids.filter(id => id === i).length !== 1)) fail('Missing or duplicate CR in execution ledger');
const packages = new Set(ledger.packages.map(p => p.id));
for (const r of ledger.requests) {
  if (!r.target || !r.acceptance || !r.scope || (r.id === 'CR004' ? r.acceptance !== 'VERIFIED_LIVE' : !packages.has(r.package))) fail('Incomplete CR traceability: ' + r.id);
}
for (const p of ledger.packages) if (p.dependsOn.some(d => !packages.has(d) || d >= p.id)) fail('Invalid package dependency: ' + p.id);
if (new Set(ledger.drafts.map(p => p.n)).size !== ledger.drafts.length) fail('Duplicate draft in inventory');
console.log('CR ledger:', ids.length, 'tracked;', ledger.requests.filter(r => r.acceptance === 'HOLD').length, 'HOLD; packages:', [...packages].join(', '));
const localVerified = ledger.requests.filter(r => r.implementationVerification === 'LOCAL_AUTOMATION_PASS');
for (const r of localVerified) {
  if (!r.verificationBatch || !r.verificationRemaining) fail('Local verification missing evidence / follow-up: ' + r.id);
  else {
    try { readFileSync(new URL('../docs/roadmap/' + r.verificationBatch, import.meta.url)); }
    catch { fail('Local verification evidence unavailable: ' + r.id); }
  }
}
const verify13 = JSON.parse(readFileSync(new URL('../docs/roadmap/SCE-VERIFY13-20261229.json', import.meta.url)));
const verifiedIds = verify13.requests.map(r => r.id);
const verifiedFiles = Object.values(verify13.groups).flatMap(g => g.suites);
if (verifiedIds.length !== 13 || new Set(verifiedIds).size !== 13 ||
    verifiedIds.some(id => !localVerified.some(r => r.id === id)) ||
    verifiedFiles.length !== verify13.suitesTotal ||
    new Set(verifiedFiles.map(f => f.path)).size !== verify13.suitesTotal ||
    verifiedFiles.reduce((n, f) => n + f.passed, 0) !== verify13.testsTotal) {
  fail('Verification-first evidence count / CR links mismatch');
}
console.log('Implementation progress:', localVerified.length, 'local automated passes;', ledger.requests.filter(r => r.acceptance === 'HOLD' && r.implementationVerification !== 'LOCAL_AUTOMATION_PASS').length, 'other HOLD; final release acceptance is independent.');
if (process.argv.includes('--classify')) {
  const base = process.argv.find(a => a.startsWith('--base='))?.slice(7) ?? ledger.stageBase;
  const baseTree = git('rev-parse', base + '^{tree}');
  if (baseTree.status !== 0) { fail('Missing base git object: ' + base); }
  else for (const draft of ledger.drafts) {
    if (draft.disposition === 'prod_excluded' || draft.disposition === 'separate_hold') {
      console.log('#' + draft.n, draft.disposition); continue;
    }
    const exists = git('cat-file', '-e', draft.sha + '^{commit}');
    if (exists.status !== 0) { console.log('#' + draft.n, 'missing source ref/object'); continue; }
    const ancestry = git('merge-base', '--is-ancestor', draft.sha, base);
    if (ancestry.status === 0) { console.log('#' + draft.n, 'ancestor (still requires QA)'); continue; }
    const result = git('merge-tree', '--write-tree', base, draft.sha);
    const actual = result.status === 0 ? (result.stdout.trim().split('\n')[0] === baseTree.stdout.trim() ? 'source equivalent' : 'new tree changes') : 'conflict or unrelated — review';
    console.log('#' + draft.n, actual);
  }
}
