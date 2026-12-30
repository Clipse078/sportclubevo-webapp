// Client tests require no Expo, credentials, network, or backend route.
// Server simulation is explicit; missing routes are a blocked gate, never a pass.
const path = require('node:path');
const fs = require('node:fs');
const { spawnSync } = require('node:child_process');
const root = path.resolve(__dirname, '../../..');
const mobile = path.resolve(__dirname, '..');
const mode = process.argv[2] || '--client';
const serverRoot = ['--server', '--privacy', '--work-read'].includes(mode) && process.argv[3] ? path.resolve(process.argv[3]) : root;
const dependencyRoot = ['--server', '--privacy', '--work-read'].includes(mode) && process.argv[4] ? path.resolve(process.argv[4]) : root;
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

if (mode === '--client' || mode === '--client-unit') {
  const files = fs.readdirSync('tests').filter(n => n.endsWith('.check.cjs') && n !== 'work.check.cjs');
  check(['--test', ...files.map(n => 'tests/' + n), '../../scripts/mobile-impact.test.cjs']);
  if (mode === '--client') check(['tests/screens.cjs', root]);
  console.log('Client-only verification; server authorization and native export are separate gates.');
} else if (mode === '--privacy') {
  check(['tests/privacy-integration.cjs', serverRoot, dependencyRoot]);
  console.log('Integrated privacy route verification; collection, delivery and device release remain disabled.');
} else if (mode === '--work-read') {
  check([path.join(dependencyRoot, 'node_modules/vitest/vitest.mjs'), 'run', '--root', serverRoot, '--maxWorkers=1',
    '--testTimeout=60000', '--hookTimeout=120000', 'lib/mobile/__tests__/native-work-read-db.test.ts']);
  console.log('Native club/work, own-player reply and assigned-task completion acceptance on a disposable database; remaining command and device gates remain separate.');
} else if (mode === '--server') {
  for (const name of ['club', 'work', 'privacy']) {
    if (!fs.existsSync(path.join(serverRoot, 'app/api/mobile', name, 'route.ts'))) {
      console.error('BLOCKED: server route missing:', name, 'in', serverRoot);
      process.exit(2);
    }
  }
  if (serverRoot === root) {
    console.error('BLOCKED: own-player replies and assigned-task completion are integrated; verified guardian, coach, task comments and move commands remain HOLD. Run test:work-read for real route and scoped reply tests.');
    process.exit(2);
  }
  console.log(serverRoot === root
    ? 'Testing integrated server source with simulated DB; not actual authorization acceptance.'
    : 'Testing explicitly selected separate server source. Not integrated or authorized for release.');
  check(['--test', 'tests/work.check.cjs'], { SCE_MOBILE_SERVER_ROOT: serverRoot });
  check(['tests/privacy-integration.cjs', serverRoot, dependencyRoot]);
} else {
  console.error('Use --client, --client-unit, --privacy, --work-read or --server [server checkout] [dependency checkout].');
  process.exit(2);
}
if (failed) process.exitCode = 1;
