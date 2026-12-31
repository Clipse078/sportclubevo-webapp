// Client tests require no Expo, credentials, network, or backend route.
// Canonical server-source and preserved proposal verification are explicit;
// missing routes/tests/dependencies are a blocked gate, never a pass.
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { spawnSync } = require('node:child_process');
const root = path.resolve(__dirname, '../../..');
const mobile = path.resolve(__dirname, '..');
const mode = process.argv[2] || '--client';
const serverRoot = ['--server', '--privacy', '--legacy-proposal'].includes(mode) && process.argv[3] ? path.resolve(process.argv[3]) : root;
const dependencyRoot = ['--server', '--privacy', '--legacy-proposal'].includes(mode) && process.argv[4] ? path.resolve(process.argv[4]) : root;
process.chdir(mobile);

let failed = false;
function check(args, env = {}) {
  const result = spawnSync(process.execPath, args, {
    stdio: 'inherit', timeout: 180000, env: { ...process.env, ...env },
  });
  if (result.status !== 0) {
    failed = true;
    console.error('Failed:', args[0]);
  }
}

function canonicalServer() {
  const suites = [
    'app/api/mobile/work/__tests__/route.test.ts',
    'lib/mobile/__tests__/member-work.test.ts',
    'lib/tenant-runtime/__tests__/member-club-branding-db.test.ts',
  ];
  const runner = path.join(dependencyRoot, 'node_modules/vitest/vitest.mjs');
  if (!fs.existsSync(runner) || suites.some(file => !fs.existsSync(path.join(serverRoot, file)))) {
    console.error('BLOCKED: canonical server suite or installed web test runner missing. No proposal fallback.');
    return false;
  }
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sce-native-canonical-'));
  const output = path.join(tmp, 'results.json');
  try {
    const result = spawnSync(process.execPath, [runner, 'run', '--maxWorkers=1', '--reporter=default', '--reporter=json', '--outputFile=' + output, ...suites], {
      cwd: serverRoot, stdio: 'inherit', timeout: 180000,
      // Match the isolated privacy runner: no inherited database URL, token or
      // provider configuration. Suites create synthetic transaction fixtures.
      env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, HOME: process.env.HOME, NODE_ENV: 'test' },
    });
    if (result.error) console.error(result.error.message);
    if (result.status !== 0 || !fs.existsSync(output)) return false;
    const report = JSON.parse(fs.readFileSync(output, 'utf8'));
    const results = report.testResults ?? [];
    const cases = results.flatMap(suite => suite.assertionResults ?? []);
    if (results.length !== suites.length || cases.length !== 50 || cases.some(test => test.status !== 'passed') || results.some(suite => suite.status !== 'passed') || report.numPendingTests || report.numTodoTests || report.numFailedTests) {
      console.error('Canonical server evidence is incomplete; require all 50 expected cases, no skips.');
      return false;
    }
    return true;
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}

if (mode === '--client' || mode === '--client-unit') {
  const files = fs.readdirSync('tests').filter(n => n.endsWith('.check.cjs') && n !== 'work.check.cjs');
  check(['--test', ...files.map(n => 'tests/' + n), '../../scripts/mobile-impact.test.cjs']);
  if (mode === '--client') check(['tests/screens.cjs', root]);
  console.log('Client-only verification; server authorization and native export are separate gates.');
} else if (mode === '--privacy') {
  check(['tests/privacy-integration.cjs', serverRoot, dependencyRoot]);
  console.log('Integrated privacy route verification; collection, delivery and device release remain disabled.');
} else if (mode === '--server') {
  for (const name of ['club', 'work', 'privacy']) {
    if (!fs.existsSync(path.join(serverRoot, 'app/api/mobile', name, 'route.ts'))) {
      console.error('BLOCKED: server route missing:', name, 'in', serverRoot);
      process.exit(2);
    }
  }
  console.log('Canonical read-only work route, own membership, branding and privacy source checks; not authenticated physical DB or native device acceptance.');
  if (!canonicalServer()) failed = true;
  check(['tests/privacy-integration.cjs', serverRoot, dependencyRoot]);
} else if (mode === '--legacy-proposal') {
  // Keep every original command-proposal assertion unchanged and available,
  // but never reinterpret it as permission to activate commands in SCE.
  if (!process.argv[3] || serverRoot === root || !fs.existsSync(path.join(serverRoot, 'app/api/mobile/work/route.ts'))) {
    console.error('BLOCKED: explicitly provide the isolated original work-command proposal checkout.');
    process.exit(2);
  }
  console.log('Preserved proposal simulation only: not the current canonical API or release acceptance.');
  check(['--test', 'tests/work.check.cjs'], { SCE_MOBILE_SERVER_ROOT: serverRoot });
} else {
  console.error('Use --client, --client-unit, --privacy, --server [canonical checkout] [dependency checkout], or --legacy-proposal [isolated proposal checkout].');
  process.exit(2);
}
if (failed) process.exitCode = 1;
