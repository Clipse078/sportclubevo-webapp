// Real integrated route and disposable Prisma database only. No credentials,
// network, hosted database, release switch, or simulated approval of real wording.
const path = require('node:path');
const fs = require('node:fs');
const { spawnSync } = require('node:child_process');
const root = path.resolve(process.argv[2] || path.join(__dirname, '../../..'));
const dependencies = path.resolve(process.argv[3] || root);
const suites = [
  'lib/consent/__tests__/member-privacy-notice-db.test.ts',
  'lib/consent/__tests__/member-privacy-migrated-db.test.ts',
];
const runner = path.join(dependencies, 'node_modules/vitest/vitest.mjs');
if (!fs.existsSync(path.join(root, 'app/api/mobile/privacy/route.ts')) ||
    suites.some(suite => !fs.existsSync(path.join(root, suite))) || !fs.existsSync(runner)) {
  console.error('BLOCKED: integrated privacy route, disposable database suite, or installed Vitest is missing.');
  process.exit(2);
}
const result = spawnSync(process.execPath, [runner, 'run', '--maxWorkers=1', ...suites], {
  cwd: root, stdio: 'inherit', timeout: 180000,
  // Remove database URLs and hosted environment variables. The suite creates
  // its own protocol-stream database and synthetic config for the route tests.
  env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, HOME: process.env.HOME, NODE_ENV: 'test' },
});
if (result.error) console.error(result.error.message);
process.exitCode = result.status ?? 1;
