#!/usr/bin/env bash
# No production or acceptance credentials, DB, delivery, deployment or
# persistent cloud resources. The public-repo CI runner performs a full local
# compilation, not authenticated STAGE acceptance. It may fetch public npm
# packages and Next's public font assets. Never run with a hosted DB URL.
set -euo pipefail
cd "$(dirname "$0")/../.."
case "${1:-}" in
  install|typecheck|build|cron-denial|shape-rehearsal|finance-regression|ledger-audit|communication-regression|scanner-protocol|scanner-engine|rights-postgres|organisation-regression|club-development-regression|consent-browser|club-postgres|native-client) ;;
  *) echo 'Expected install, typecheck, build, cron-denial, shape-rehearsal, finance-regression, ledger-audit, communication-regression, scanner-protocol scanner-engine, rights-postgres, organisation-regression, club-development-regression, consent-browser, club-postgres or native-client' >&2; exit 2 ;;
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
    # Real Prisma readers over a disposable, schema-only local PGlite fixture.
    # No hosted data or finance write workflow is exercised.
    safe_env node_modules/.bin/vitest run --config scripts/stage/vitest.offline.mjs scripts/stage/finance-connected.offline.test.mjs --maxWorkers=1
    # Connected invoice/party/household, stored banking evidence and pure credit preview.
    safe_env node_modules/.bin/vitest run --config scripts/stage/vitest.offline.mjs scripts/stage/finance-operational.offline.test.mjs --maxWorkers=1
    ;;
  communication-regression)
    safe_env node_modules/.bin/vitest run --maxWorkers=2 lib/communication lib/sponsoring \
      components/admin/communication components/admin/communications components/admin/sponsoring \
      components/admin/teams/communication app/api/communication app/api/sponsoring \
      'app/api/tenants/[tenantSlug]/communications' 'app/(admin)/dashboard/communication' \
      'app/(admin)/dashboard/admin/communications' 'app/(admin)/dashboard/sponsoring'
    ;;
  organisation-regression)
    # The Person/User linking integration suite requires the guarded service
    # below; do not turn a denied local DB connection into a false pass.
    safe_env node_modules/.bin/vitest run --maxWorkers=2 --exclude lib/people/__tests__/admin-masterdata-ux-01-c1-person-user-link.test.ts \
      lib/org lib/people lib/teams components/admin/org components/admin/persons app/api/org-units app/api/people \
      app/api/teams/register/__tests__/route.test.ts \
      'app/api/seasons/[seasonId]/team-rollover/__tests__/route.test.ts' \
      'app/(admin)/dashboard/org-units' 'app/(admin)/dashboard/persons' \
      components/admin/roles/__tests__/EffectiveAccessViewer.test.tsx \
      components/admin/roles/__tests__/RolesAdminTabs.test.tsx \
      app/api/tenant/effective-access 'app/(admin)/dashboard/administration/roles/effective-access' \
      'app/api/tenant/roles/[id]/members' \
      app/api/branding/sport-profile/__tests__/route.test.ts \
      app/api/membership-categories/__tests__/route.test.ts \
      components/admin/facilities/__tests__/FacilitySportIcons.test.tsx \
      components/admin/meetings/__tests__/MeetingLocationGlyph.test.tsx \
      components/admin/branding/__tests__/SportProfileSettingsForm.test.tsx
    # Self-service tenant/subject/roster boundary uses only the disposable DB.
    safe_env node_modules/.bin/vitest run --maxWorkers=2 \
      lib/participation/__tests__ lib/attendance/__tests__ lib/personal-actions/__tests__ \
      lib/requirements/__tests__/aufgaben-06g5-requirement-integration-seams.test.ts \
      lib/notifications/__tests__/participation-deadline-processor.test.ts \
      lib/notifications/__tests__/aufgaben-06g4-requirement-notifications.test.ts \
      lib/notifications/__tests__/aufgaben-06g10-requirement-notification-reminder-polish.test.ts \
      lib/match-squad/__tests__ lib/dashboard/personal-context/__tests__ \
      lib/dashboard/__tests__/live-dashboard-projection-scope.test.ts \
      lib/dashboard/__tests__/live-dashboard-rebuild-scope.test.ts \
      lib/dashboard/__tests__/sce-activity-ux-01r5-read-model-presentation.test.ts \
      lib/dashboard/__tests__/sce-perf-dashboard-02-read-model.test.ts \
      lib/auth/__tests__/session-context.test.ts lib/auth/__tests__/trusted-session-state.test.ts \
      lib/training/__tests__/sce-activity-create-01d.test.ts
    ;;
  club-development-regression)
    # The integration files self-gate where a disposable database is required.
    # The two consent browser suites run separately with a mandatory browser.
    safe_env node_modules/.bin/vitest run --maxWorkers=2 \
      --exclude lib/consent/__tests__/preview-responsive.test.ts \
      --exclude lib/consent/__tests__/signed-receipt-download.test.ts \
      --exclude lib/club-development/__tests__/sce-public-reference.integration.test.ts \
      lib/club-development lib/club-operations lib/discipline lib/consent \
      components/admin/club-development 'app/(admin)/vereinsleitung' \
      app/api/club-development
    safe_env node_modules/.bin/vitest run --maxWorkers=2 \
      --exclude lib/email/templates/__tests__/tenant-header.browser.test.ts \
      lib/permissions/__tests__ lib/visibility/__tests__ lib/calendar/__tests__ lib/targets/__tests__ \
      app/api/targets app/api/initiatives app/api/meetings lib/email/templates/__tests__ \
      components/admin/targets/__tests__/GoalDocumentsSection.test.tsx \
      lib/workspace/malware-scan/__tests__/content-delivery-clean-only.test.ts
    # Knowledge workspace and read-only landing: synthetic database only, no hosted setup.
    safe_env node_modules/.bin/vitest run --maxWorkers=2 \
      'app/(admin)/dashboard/dokumentation/__tests__' 'app/(admin)/dashboard/dokumentation/p/[pageId]/__tests__' \
      app/api/tenant-documentation/spaces/__tests__ components/admin/knowledge/__tests__ \
      components/admin/workspace/__tests__ components/admin/tenant-documentation/__tests__ \
      lib/workspace/access/__tests__ \
      lib/tenant-documentation/__tests__/initialize-documentation-db.test.ts \
      lib/tenant-documentation/__tests__/documentation-read-api-db.test.ts \
      lib/tenant-documentation/__tests__/page-tree-batch.test.ts \
      lib/tenant-documentation/__tests__/sce-tenant-documentation-route-access.test.ts
    ;;
  consent-browser)
    # Explicit launch proof prevents browser specs' local missing-binary
    # skip condition from silently passing this CI release gate.
    safe_env node --input-type=module -e '
      import { chromium } from "playwright";
      import { existsSync } from "node:fs";
      const executablePath = chromium.executablePath();
      if (!existsSync(executablePath)) throw new Error("Installed Chromium required");
      const browser = await chromium.launch({ executablePath });
      try { console.log("Verified installed Chromium:", browser.version()); }
      finally { await browser.close(); }
    '
    safe_env node_modules/.bin/vitest run --maxWorkers=1 \
      lib/consent/__tests__/preview-responsive.test.ts \
      lib/consent/__tests__/signed-receipt-download.test.ts \
      lib/email/templates/__tests__/tenant-header.browser.test.ts \
      lib/org/RosterPlan.browser.test.mts
    # Actual register component + synthetic read-only Prisma data, same browser.
    safe_env node_modules/.bin/vitest run --config scripts/stage/vitest.offline.mjs scripts/stage/finance-register-render.offline.test.mjs --maxWorkers=1
    ;;
  scanner-protocol)
    safe_env node --test scripts/private-attachment-scanner/scanner-gateway.test.mjs
    ;;
  scanner-engine)
    safe_env node scripts/private-attachment-scanner/run-real-clamd.mjs
    ;;
  rights-postgres)
    # Unlike the build's deliberately unreachable placeholder, this fixed URL
    # targets the ephemeral service defined in this exact public-draft job.
    # Refuse invocation anywhere else and never reuse an existing schema.
    if [[ "${GITHUB_ACTIONS:-}" != true || "${GITHUB_EVENT_NAME:-}" != pull_request ||
          "${GITHUB_REPOSITORY:-}" != Clipse078/sportclubevo-webapp ||
          "${SCE_RIGHTS_CI:-}" != exact-draft-1165 ]]; then
      echo "Refusing database-backed rights tests outside the exact draft CI job." >&2
      exit 2
    fi
    rights_url='postgresql://sce_test:disposable_ci_only@127.0.0.1:5432/sce_rights_test'
    rights_env() {
      safe_env env DATABASE_URL="$rights_url" TEST_DATABASE_URL="$rights_url" "$@"
    }
    rights_env node --input-type=module -e '
      import pg from "pg";
      const client = new pg.Client({ connectionString: process.env.TEST_DATABASE_URL });
      await client.connect();
      try {
        const result = await client.query("SELECT current_database() AS db, current_user AS role, (SELECT count(*)::int FROM pg_class c JOIN pg_namespace n ON c.relnamespace=n.oid WHERE n.nspname = $1) AS relations", ["public"]);
        const row = result.rows[0];
        if (row.db !== "sce_rights_test" || row.role !== "sce_test" || row.relations !== 0) throw new Error("Expected empty disposable rights service.");
        console.log("Verified empty disposable PostgreSQL rights database");
      } finally { await client.end(); }
    '
    rights_env node_modules/.bin/prisma generate
    rights_env node_modules/.bin/prisma db push
    rights_env node_modules/.bin/vitest run --maxWorkers=1 --hookTimeout=30000 --testTimeout=30000 \
      lib/auth/__tests__/canonical-session-db.test.ts \
      lib/people/__tests__/admin-masterdata-ux-01-c1-person-user-link.test.ts \
      lib/roles/__tests__/admin-masterdata-ux-01-person-role-assignment.test.ts \
      lib/roles/__tests__/canonical-admin-workspace.test.ts \
      lib/roles/__tests__/canonical-scope-resolver.test.ts \
      lib/roles/__tests__/org-access-02-scoped-mutations.test.ts \
      lib/roles/__tests__/platform-role-metadata.test.ts \
      lib/roles/__tests__/rperm-05-effective-access.test.ts \
      lib/roles/__tests__/rperm-05-mutations.test.ts \
      lib/roles/__tests__/rperm-05-tenant-queries.test.ts \
      lib/roles/__tests__/rperm-05c1-platform-permission-scope.test.ts \
      lib/roles/__tests__/rperm-05c1-platform-user-roles.test.ts \
      lib/roles/__tests__/user-admin-02c-set-tenant-user-roles.test.ts
    ;;
  club-postgres)
    # Independent empty service: the legacy reference suite deliberately owns
    # its global sequence. Never run it on the rights service or hosted DB.
    if [[ "${GITHUB_ACTIONS:-}" != true || "${GITHUB_EVENT_NAME:-}" != pull_request ||
          "${GITHUB_REPOSITORY:-}" != Clipse078/sportclubevo-webapp ||
          "${SCE_CLUB_CI:-}" != exact-draft-1165 ]]; then
      echo "Refusing database-backed club tests outside the exact draft CI job." >&2
      exit 2
    fi
    club_url='postgresql://sce_test:disposable_ci_only@127.0.0.1:5432/sce_club_test'
    club_env() {
      safe_env env DATABASE_URL="$club_url" TEST_DATABASE_URL="$club_url" "$@"
    }
    club_env node --input-type=module -e '
      import pg from "pg";
      const client = new pg.Client({ connectionString: process.env.TEST_DATABASE_URL });
      await client.connect();
      try {
        const result = await client.query("SELECT current_database() AS db, current_user AS role, (SELECT count(*)::int FROM pg_class c JOIN pg_namespace n ON c.relnamespace=n.oid WHERE n.nspname = $1) AS relations", ["public"]);
        const row = result.rows[0];
        if (row.db !== "sce_club_test" || row.role !== "sce_test" || row.relations !== 0) throw new Error("Expected empty disposable club service.");
        console.log("Verified empty disposable PostgreSQL club database");
      } finally { await client.end(); }
    '
    club_env node_modules/.bin/prisma generate
    club_env node_modules/.bin/prisma db push
    club_env node_modules/.bin/vitest run --maxWorkers=1 --hookTimeout=30000 --testTimeout=30000 \
      lib/club-development/__tests__/sce-public-reference.integration.test.ts
    club_env node_modules/.bin/vitest run --maxWorkers=1 --hookTimeout=30000 --testTimeout=30000 \
      lib/club-development/__tests__/sce-cd-connected-workflow.integration.test.ts \
      lib/club-development/__tests__/sce-cd-04r2-sprint-close-concurrency.integration.test.ts \
      'app/api/targets/[id]/__tests__/route.put-metrics.integration.test.ts' \
      lib/targets/__tests__/target-document-references.integration.test.ts \
      lib/permissions/__tests__/strategic-api-live-rights.integration.test.ts
    ;;
  native-client)
    # Isolated source + DOM host checks only; no Expo binaries, server
    # activation, real user or hosted API calls in this gate.
    safe_env node apps/mobile/scripts/checkpoint.cjs --client
    safe_env node_modules/.bin/eslint apps/mobile scripts/mobile-impact.cjs scripts/mobile-impact.test.cjs eslint.config.mjs --max-warnings=0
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
