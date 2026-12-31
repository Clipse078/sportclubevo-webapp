#!/usr/bin/env bash
# Only for the already-provisioned, ephemeral PostgreSQL 16 service of a
# first-six pull-request CI job; never use an application/hosted database.
# https://www.postgresql.org/docs/16/pgstatstatements.html
# https://docs.github.com/en/actions/reference/workflows-and-actions/contexts
set -euo pipefail
test "${GITHUB_ACTIONS:-}" = true
test "${RUNNER_ENVIRONMENT:-}" = github-hosted
container="${SCE_DISPOSABLE_POSTGRES_CONTAINER:?Missing explicit job service container ID}"
[[ "$container" =~ ^[0-9a-f]{64}$ ]]
test "$(docker inspect --format '{{.Config.Image}}' "$container")" = postgres:16
test "$(docker exec "$container" psql -U fca -d postgres -Atc 'SELECT current_database()')" = postgres
# The service is disposable and this takes place before fixture provisioning.
# Keep all data in this container. Do not enable raw SQL/parameter logging.
docker exec "$container" psql -U fca -d postgres -v ON_ERROR_STOP=1 -c "ALTER SYSTEM SET shared_preload_libraries='pg_stat_statements'"
docker restart "$container" >/dev/null
for attempt in $(seq 1 40); do
  if docker exec "$container" pg_isready -U fca -d postgres >/dev/null 2>&1; then break; fi
  sleep 1
done
docker exec "$container" psql -U fca -d postgres -v ON_ERROR_STOP=1 -c 'CREATE EXTENSION IF NOT EXISTS pg_stat_statements'
docker exec "$container" psql -U fca -d postgres -v ON_ERROR_STOP=1 -Atc 'SELECT count(*) FROM pg_stat_statements' >/dev/null
echo "Disposable PostgreSQL aggregate statement statistics enabled"
