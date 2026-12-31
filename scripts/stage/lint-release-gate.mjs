import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { relative, resolve, isAbsolute, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

function normalizePath(root, filePath) {
  const path = relative(resolve(root), resolve(root, filePath));
  if (!path || isAbsolute(path) || path === '..' || path.startsWith('..' + sep)) {
    throw new Error('ESLint result outside exact repository root');
  }
  return path.split(sep).join('/');
}
function gitBlobSha(content) {
  return createHash('sha1').update(`blob ${content.length}\0`).update(content).digest('hex');
}
function signature(message) {
  return JSON.stringify([message.ruleId ?? null, String(message.message).split('\n')[0], message.line ?? 0, message.column ?? 0]);
}

// No ESLint rules are disabled. Only precisely identified errors in unchanged
// legacy blobs may appear in a STAGE release; all modified/new files must lint clean.
export function evaluateLintRelease(results, baseline, { root, read = readFileSync } = {}) {
  if (!Array.isArray(results) || results.length === 0 || !baseline || baseline.schema !== 1 || !/^[a-f0-9]{40}$/.test(baseline.stageBase) || !baseline.files || typeof baseline.files !== 'object') {
    throw new Error('Missing or invalid full ESLint report / debt baseline');
  }
  const violations = [];
  const seen = new Set();
  let errors = 0, warnings = 0, inherited = 0;
  for (const result of results) {
    const path = normalizePath(root, result.filePath);
    if (seen.has(path) || !Array.isArray(result.messages)) throw new Error('Malformed or duplicate ESLint file result');
    seen.add(path);
    const actual = result.messages.filter(m => m.severity === 2);
    const actualWarnings = result.messages.filter(m => m.severity === 1);
    if (actual.length !== result.errorCount || actualWarnings.length !== result.warningCount) throw new Error(`Inconsistent ESLint counters: ${path}`);
    errors += actual.length; warnings += actualWarnings.length;
    if (!actual.length) continue;
    const debt = Object.hasOwn(baseline.files, path) ? baseline.files[path] : null;
    const unchanged = debt && /^[a-f0-9]{40}$/.test(debt.blob) && gitBlobSha(read(resolve(root, path))) === debt.blob;
    const remaining = new Map(Object.entries(debt?.errors ?? {}));
    for (const m of actual) {
      const key = signature(m);
      const count = remaining.get(key) ?? 0;
      if (!m.fatal && unchanged && Number.isInteger(count) && count > 0) {
        remaining.set(key, count - 1); inherited++;
      } else {
        violations.push({ path, line: m.line, column: m.column, rule: m.ruleId, reason: m.fatal ? 'fatal diagnostic' : unchanged ? 'new diagnostic' : 'new or modified file with lint error', message: String(m.message).split('\n')[0] });
      }
    }
  }
  return { ok: violations.length === 0, errors, warnings, inherited, violations };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const [, , report, baseline] = process.argv;
    if (!report || !baseline) throw new Error('Usage: node lint-release-gate.mjs <eslint-json> <reviewed-baseline-json>');
    const result = evaluateLintRelease(JSON.parse(readFileSync(report, 'utf8')), JSON.parse(readFileSync(baseline, 'utf8')), { root: process.cwd() });
    console.log(JSON.stringify(result, null, 2));
    if (!result.ok) process.exitCode = 1;
    else if (result.errors > 0) console.log('STAGE lint ratchet passed; repository-wide legacy errors remain and npm run lint is NOT green.');
  } catch (error) { console.error(error instanceof Error ? error.message : error); process.exitCode = 1; }
}
