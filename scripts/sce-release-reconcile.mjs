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
