#!/usr/bin/env bash
# No production or acceptance credentials, DB, delivery, deployment or
# persistent cloud resources. The public-repo CI runner performs a full local
# compilation, not authenticated STAGE acceptance. It may fetch public npm
# packages and Next's public font assets. Never run with a hosted DB URL.
set -euo pipefail
cd "$(dirname "$0")/../.."
case "${1:-}" in
  install|typecheck|build|cron-denial|shape-rehearsal|finance-regression|ledger-audit|communication-regression|scanner-protocol|scanner-engine) ;;
  *) echo 'Expected install, typecheck, build, cron-denial, shape-rehearsal, finance-regression, ledger-audit, communication-regression, scanner-protocol or scanner-engine' >&2; exit 2 ;;
esac
# dotenv/Next must not discover credentials even if this utility is run by
# hand in a working copy. CI has only the tracked .env.example.
for file in .env .env.local .env.development .env.development.local .env.test .env.test.local .env.production .env.production.local; do
  if [[ -e "$file" || -L "$file" ]]; then
    echo "Refusing full build with an application environment file present." >&2
    exit 2
  fi
done
# No inherited runner tokens, deployment IDs, external API keys or user
# configuration. The loopback port is deliberately not a real database.
safe_env() {
  env -i PATH="$PATH" HOME="$HOME" CI=true \
    APP_ENV=local NEXT_TELEMETRY_DISABLED=1 \
    DATABASE_URL='postgresql://sce_build:disposable_ci_only@127.0.0.1:1/sce_build?connect_timeout=1' \
    NEXTAUTH_URL='http://127.0.0.1:3000' \
    AUTH_SECRET='disposable-build-only-not-a-deployed-secret-000000' \
    NEXTAUTH_SECRET='disposable-build-only-not-a-deployed-secret-000000' \
    SCE_CLUBCORNER_LIVE_ENABLED=false \
    SCE_CONSENT_LIVE_ENABLED=false \
    SCE_CONSENT_LIVE_DELIVERY_ENABLED=false \
    SCE_CONSENT_INVITATION_SEND_ENABLED=false \
    SCE_CONSENT_REMINDER_SEND_ENABLED=false \
    "$@"
}
case "$1" in
  install)
    safe_env npm ci --no-audit --no-fund
    ;;
  cron-denial)
    safe_env node_modules/.bin/vitest run lib/server/__tests__/acceptance-cron-denial.test.ts --maxWorkers=1
    ;;
  shape-rehearsal)
    safe_env node_modules/.bin/vitest run --config scripts/stage/vitest.offline.mjs scripts/stage/structure-shape-refresh.offline.test.mjs --maxWorkers=1
    ;;
  ledger-audit)
    safe_env node --test scripts/stage/migration-ledger-audit.test.mjs
    ;;
  finance-regression)
    safe_env node_modules/.bin/vitest run --maxWorkers=2 lib/finance components/admin/finance \
      components/public/finance app/api/dashboard/finance 'app/(admin)/dashboard/finance' app/api/share/finance
    ;;
  communication-regression)
    safe_env node_modules/.bin/vitest run --maxWorkers=2 lib/communication lib/sponsoring \
      components/admin/communication components/admin/communications components/admin/sponsoring \
      components/admin/teams/communication app/api/communication app/api/sponsoring \
      'app/api/tenants/[tenantSlug]/communications' 'app/(admin)/dashboard/communication' \
      'app/(admin)/dashboard/admin/communications' 'app/(admin)/dashboard/sponsoring'
    ;;
  scanner-protocol)
    safe_env node --test scripts/private-attachment-scanner/scanner-gateway.test.mjs
    ;;
  scanner-engine)
    safe_env node scripts/private-attachment-scanner/run-real-clamd.mjs
    ;;
  typecheck)
    safe_env node_modules/.bin/next typegen
    safe_env node --max-old-space-size=12288 node_modules/typescript/bin/tsc \
      -p tsconfig.build.json --noEmit --incremental false --extendedDiagnostics
    ;;
  build)
    # Preserve the application build, preflight, typecheck and postbuild.
    # The guarded release-only postbuild exits when Vercel metadata is absent.
    safe_env npm run build
    ;;
esac
