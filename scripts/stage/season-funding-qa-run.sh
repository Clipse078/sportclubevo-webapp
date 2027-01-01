#!/usr/bin/env bash
# Existing isolated runner only. The reset is restricted to its disposable loopback database.
set -euo pipefail
cd "$(dirname "$0")/../.."
case "${1:-}" in baseline|candidate|material-baseline|material-candidate|cart|shortage|search|photo|receipt|quote|receipt-bill|cross-year|handoff|trainer-equipment) ;; *) exit 2;; esac
export SCE_FUNDING_QA_SCOPE=all
case "$1" in material-baseline|material-candidate) export SCE_FUNDING_QA_SCOPE=material ;; esac
export SCE_FUNDING_QA_MODE="${1#material-}" SCE_FUNDING_QA_REVISION="$(git rev-parse HEAD)"
# No inherited provider keys, production/acceptance credentials, or deployment inputs.
env -i PATH="$PATH" HOME="$HOME" CI=true APP_ENV=local NEXT_TELEMETRY_DISABLED=1 SCE_FUNDING_QA_MODE="$SCE_FUNDING_QA_MODE" SCE_FUNDING_QA_REVISION="$SCE_FUNDING_QA_REVISION" SCE_FUNDING_QA_SCOPE="$SCE_FUNDING_QA_SCOPE" bash -euo pipefail <<'SH'
export DATABASE_URL_VERIFICATION='postgresql://fca:fca_dev@127.0.0.1:5432/sce_ds2_07g_verification'
export DATABASE_URL="$DATABASE_URL_VERIFICATION" DIRECT_URL="$DATABASE_URL_VERIFICATION"
export SCE_DS2_07G_VERIFICATION_CONFIRM=SCE_DS2_07G_ISOLATED_VERIFICATION_MUTATION
export SCE_OPERATION_AUTHORIZATION=sce-ds2-07g-verification:local
export SCE_DS2_07G_VERIFICATION_PERSONA_PASSWORD="$(openssl rand -hex 24)"
export AUTH_SECRET="$(openssl rand -hex 32)" NEXTAUTH_URL=http://127.0.0.1:3000 AUTH_TRUST_HOST=true
export NEXTAUTH_SECRET="$AUTH_SECRET" APP_BASE_URL=http://127.0.0.1:3000
export SCE_CLUBCORNER_LIVE_ENABLED=false SCE_CONSENT_LIVE_ENABLED=false SCE_CONSENT_LIVE_DELIVERY_ENABLED=false SCE_CONSENT_INVITATION_SEND_ENABLED=false SCE_CONSENT_REMINDER_SEND_ENABLED=false
# Same schema/seed for each exact revision, no inherited rows from prior custody tests.
node_modules/.bin/tsx -e '
import {Pool} from "pg";
import {assertSafeVerificationDatabase,assertVerificationMutationAuthorized} from "./lib/test/safe-verification-database";
async function main(){
  if(process.env.CI!=="true"||process.env.APP_ENV!=="local")throw Error("CI only");
  assertVerificationMutationAuthorized();
  const verified=assertSafeVerificationDatabase();
  const u=new URL(verified);
  if(u.hostname!=="127.0.0.1"||u.port!=="5432"||u.pathname!=="/sce_ds2_07g_verification"||process.env.DATABASE_URL!==verified||process.env.DIRECT_URL!==verified)throw Error("Disposable local database only");
  u.pathname="/postgres";
  const pool=new Pool({connectionString:u.toString()});
  try{await pool.query("DROP DATABASE IF EXISTS sce_ds2_07g_verification WITH (FORCE)");}finally{await pool.end();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});'
npm run ds2-07g:provision-verification-db
npm run ds2-07g:seed-verification-fixtures
if [ "$SCE_FUNDING_QA_MODE" = photo ]; then
  mkdir -p .tmp/workspace-preview-tls
  openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj '/CN=127.0.0.1' -addext 'subjectAltName=IP:127.0.0.1' -keyout .tmp/workspace-preview-tls/key.pem -out .tmp/workspace-preview-tls/cert.pem >/dev/null 2>&1
  export NODE_EXTRA_CA_CERTS="$PWD/.tmp/workspace-preview-tls/cert.pem"
  export WORKSPACE_S3_ENDPOINT="https://127.0.0.1:3443" WORKSPACE_S3_BUCKET="sce-fixture" WORKSPACE_S3_REGION="us-east-1" WORKSPACE_S3_FORCE_PATH_STYLE=true
  export WORKSPACE_S3_ACCESS_KEY_ID="synthetic-loopback-test" WORKSPACE_S3_SECRET_ACCESS_KEY="synthetic-loopback-test-only"
fi
node_modules/.bin/next start --hostname 127.0.0.1 --port 3000 > /tmp/sce-funding-qa-server.log 2>&1 &
server=$!
trap 'kill "$server" 2>/dev/null || true; wait "$server" 2>/dev/null || true' EXIT
for attempt in $(seq 1 60); do
  if curl --fail --silent http://127.0.0.1:3000/api/auth/csrf >/dev/null; then break; fi
  kill -0 "$server" || exit 1
  sleep 2
done
curl --fail --silent http://127.0.0.1:3000/api/auth/csrf >/dev/null
case "$SCE_FUNDING_QA_MODE" in
  cart) script=scripts/stage/team-order-fulfilment-authenticated.ts ;;
  shortage) script=scripts/stage/team-shortage-authenticated.ts ;;
  search) script=scripts/stage/global-search-authenticated.ts ;;
  photo) script=scripts/stage/material-photo-authenticated.ts ;;
  receipt) script=scripts/stage/cart-receipt-authenticated.ts ;;
  quote) script=scripts/stage/supplier-quote-policy-authenticated.ts ;;
  receipt-bill) script=scripts/stage/receipt-bill-variance-authenticated.ts ;;
  cross-year) script=scripts/stage/cross-year-funding-authenticated.ts ;;
  handoff) script=scripts/stage/procurement-handoff-authenticated.ts ;;
  trainer-equipment) script=scripts/stage/trainer-team-equipment-authenticated.ts ;;
  *) script=scripts/stage/season-funding-authenticated-performance.ts ;;
esac
node_modules/.bin/tsx "$script" || { tail -80 /tmp/sce-funding-qa-server.log; exit 1; }
SH
