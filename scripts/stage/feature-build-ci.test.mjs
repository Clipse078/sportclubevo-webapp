import { test } from "node:test";
import assert from "node:assert/strict";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const script = fileURLToPath(new URL("./feature-build-ci.sh", import.meta.url));
test("build CI only uses a synthetic environment and keeps the real strict build commands", () => {
  const root = mkdtempSync(join(tmpdir(), "sce-build-guard-"));
  try {
    mkdirSync(join(root,"scripts/stage"),{recursive:true});
    mkdirSync(join(root,"bin"));
    mkdirSync(join(root,"node_modules/.bin"),{recursive:true});
    const target=join(root,"scripts/stage/feature-build-ci.sh");
    copyFileSync(script,target);
    // Stub commands inspect the environment without printing any real values.
    const stub = `#!/bin/sh
set -eu
test -z "${'$'}{VERCEL_ENV:-}"
test -z "${'$'}{VERCEL_TARGET_ENV:-}"
test -z "${'$'}{VERCEL_TOKEN:-}"
test -z "${'$'}{RESEND_API_KEY:-}"
test -z "${'$'}{DIRECT_URL:-}"
test -z "${'$'}{GITHUB_TOKEN:-}"
test -z "${'$'}{CRON_SECRET:-}"
test -z "${'$'}{ACCEPTANCE_ENABLED_EXTERNAL_PROVIDERS:-}"
test "${'$'}{DATABASE_URL}" = 'postgresql://sce_build:disposable_ci_only@127.0.0.1:1/sce_build?connect_timeout=1'
test "${'$'}{APP_ENV}" = local
test "${'$'}{SCE_CONSENT_LIVE_ENABLED}" = false
test "${'$'}{SCE_CLUBCORNER_LIVE_ENABLED}" = false
printf '%s %s\\n' "\$0" "\$*" >> calls.log
`;
    for (const f of ["bin/npm","bin/node","node_modules/.bin/next","node_modules/.bin/vitest"]) writeFileSync(join(root,f),stub,{mode:0o755});
    const env = {...process.env,PATH:join(root,"bin")+":"+process.env.PATH,
      VERCEL_ENV:"production",VERCEL_TARGET_ENV:"production",VERCEL_TOKEN:"fake",RESEND_API_KEY:"fake",
      DIRECT_URL:"fake-hosted-url",GITHUB_TOKEN:"fake",DATABASE_URL:"fake-hosted-url",
      CRON_SECRET:"fake",ACCEPTANCE_ENABLED_EXTERNAL_PROVIDERS:"cron"};
    const run=arg=>spawnSync("bash",[target,arg],{env,cwd:root,encoding:"utf8"});
    for (const arg of ["install","cron-denial","shape-rehearsal","finance-regression","ledger-audit","communication-regression","organisation-regression","club-development-regression","consent-browser","scanner-protocol","scanner-engine","typecheck","build"]) {
      const result=run(arg);
      assert.equal(result.status,0,result.stderr);
    }
    assert.equal(run("rights-postgres").status,2);
    assert.equal(run("club-postgres").status,2);
    const log=readFileSync(join(root,"calls.log"),"utf8");
    assert.match(log,/npm ci --no-audit --no-fund/);
    assert.match(log,/vitest run lib\/server\/__tests__\/acceptance-cron-denial\.test\.ts --maxWorkers=1/);
    assert.match(log,/vitest run --config scripts\/stage\/vitest\.offline\.mjs scripts\/stage\/structure-shape-refresh\.offline\.test\.mjs --maxWorkers=1/);
    assert.match(log,/vitest run --maxWorkers=2 lib\/finance components\/admin\/finance components\/public\/finance app\/api\/dashboard\/finance app\/\(admin\)\/dashboard\/finance app\/api\/share\/finance/);
    assert.match(log,/vitest run --config scripts\/stage\/vitest\.offline\.mjs scripts\/stage\/finance-connected\.offline\.test\.mjs --maxWorkers=1/);
    assert.match(log,/vitest run --config scripts\/stage\/vitest\.offline\.mjs scripts\/stage\/finance-operational\.offline\.test\.mjs --maxWorkers=1/);
    assert.match(log,/node --test scripts\/stage\/migration-ledger-audit\.test\.mjs/);
    assert.match(log,/vitest run --maxWorkers=2 lib\/communication lib\/sponsoring components\/admin\/communication/);
    assert.match(log,/vitest run --maxWorkers=2 --exclude lib\/people\/__tests__\/admin-masterdata-ux-01-c1-person-user-link\.test\.ts/);
    assert.match(log,/vitest run --maxWorkers=2 --exclude lib\/consent\/__tests__\/preview-responsive\.test\.ts --exclude lib\/consent\/__tests__\/signed-receipt-download\.test\.ts --exclude lib\/club-development\/__tests__\/sce-public-reference\.integration\.test\.ts lib\/club-development/);
    assert.match(log,/vitest run --maxWorkers=2 --exclude lib\/email\/templates\/__tests__\/tenant-header\.browser\.test\.ts lib\/permissions\/__tests__ lib\/visibility\/__tests__ lib\/calendar\/__tests__ lib\/targets\/__tests__ app\/api\/targets app\/api\/initiatives app\/api\/meetings lib\/email\/templates\/__tests__/);
    assert.match(log,/chromium\.launch\(\{ executablePath \}\)/);
    assert.match(log,/vitest run --maxWorkers=1 lib\/consent\/__tests__\/preview-responsive\.test\.ts lib\/consent\/__tests__\/signed-receipt-download\.test\.ts lib\/email\/templates\/__tests__\/tenant-header\.browser\.test\.ts/);
    assert.match(log,/vitest run --config scripts\/stage\/vitest\.offline\.mjs scripts\/stage\/finance-register-render\.offline\.test\.mjs --maxWorkers=1/);
    assert.match(log,/node --test scripts\/private-attachment-scanner\/scanner-gateway\.test\.mjs/);
    assert.match(log,/node scripts\/private-attachment-scanner\/run-real-clamd\.mjs/);
    assert.match(log,/next typegen/);
    assert.match(log,/tsc -p tsconfig\.build\.json --noEmit --incremental false --extendedDiagnostics/);
    assert.match(log,/npm run build/);
    writeFileSync(join(root,".env.production.local"),"DUMMY=never-loaded");
    assert.equal(run("build").status,2);
    assert.equal(run("cron-denial").status,2);
    assert.equal(run("shape-rehearsal").status,2);
    assert.equal(run("finance-regression").status,2);
    assert.equal(run("ledger-audit").status,2);
    assert.equal(run("communication-regression").status,2);
    assert.equal(run("organisation-regression").status,2);
    assert.equal(run("club-development-regression").status,2);
    assert.equal(run("consent-browser").status,2);
    assert.equal(run("scanner-protocol").status,2);
    assert.equal(run("scanner-engine").status,2);
    assert.equal(run("rights-postgres").status,2);
    assert.equal(run("club-postgres").status,2);
    assert.equal(run("invalid").status,2);
    assert.equal(readFileSync(join(root,"calls.log"),"utf8"),log);
  } finally {rmSync(root,{recursive:true,force:true});}
});
