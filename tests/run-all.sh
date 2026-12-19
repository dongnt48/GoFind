#!/bin/sh
set -eu
cd "$(dirname "$0")/.."

PROJECT="${GOFIND_TEST_PROJECT:-gofind-autotest}"
PORT="${GOFIND_TEST_PORT:-3195}"

cleanup() {
  COMPOSE_PROJECT_NAME="$PROJECT" GOFIND_PORT="$PORT" docker compose down -v >/dev/null 2>&1 || true
}
trap cleanup EXIT INT TERM

echo "==> [1/6] Starting clean isolated Docker Compose stack ($PROJECT on port $PORT)..."
cleanup
COMPOSE_PROJECT_NAME="$PROJECT" GOFIND_PORT="$PORT" docker compose up -d --build --wait

echo "==> [2/6] Verifying Phase 1 transport & PostgreSQL role isolation..."
COMPOSE_PROJECT_NAME="$PROJECT" docker compose exec -T -e ORIGIN=http://frontend backend node --input-type=module < tests/phase-one.mjs
COMPOSE_PROJECT_NAME="$PROJECT" docker compose exec -T postgres psql -U postgres -d gofind -v ON_ERROR_STOP=1 <<'SQL'
DO $$
BEGIN
  IF has_table_privilege('ai_service_user','business.listings','SELECT')
     OR has_schema_privilege('ai_service_user','business','USAGE')
     OR has_table_privilege('backend_user','business.bookings','INSERT')
     OR has_table_privilege('backend_user','ai.model_calls','SELECT') THEN
    RAISE EXCEPTION 'Unexpected cross-schema or booking permission';
  END IF;
END
$$;
SQL

echo "==> [3/6] Running Vietnamese money/date normalization & AI transport privacy tests..."
COMPOSE_PROJECT_NAME="$PROJECT" docker compose exec -T backend node --input-type=module < tests/normalization.mjs
COMPOSE_PROJECT_NAME="$PROJECT" docker compose exec -T backend node --input-type=module < tests/assistant-privacy.mjs

echo "==> [4/6] Copying test fixtures into backend container for Docker-only execution..."
COMPOSE_PROJECT_NAME="$PROJECT" docker compose exec -T backend rm -rf /tmp/gofind-suite
COMPOSE_PROJECT_NAME="$PROJECT" docker compose exec -T backend mkdir -p /tmp/gofind-suite
COMPOSE_PROJECT_NAME="$PROJECT" docker compose cp tests "$PROJECT-backend-1":/tmp/gofind-suite/tests 2>/dev/null || \
  docker cp tests "$(COMPOSE_PROJECT_NAME="$PROJECT" docker compose ps -q backend)":/tmp/gofind-suite/tests
COMPOSE_PROJECT_NAME="$PROJECT" docker compose cp data "$PROJECT-backend-1":/tmp/gofind-suite/data 2>/dev/null || \
  docker cp data "$(COMPOSE_PROJECT_NAME="$PROJECT" docker compose ps -q backend)":/tmp/gofind-suite/data

run_suite() {
  echo "    -> $1"
  COMPOSE_PROJECT_NAME="$PROJECT" docker compose exec -T \
    -e ORIGIN=http://frontend \
    -e IN_BACKEND_CONTAINER=1 \
    backend node --test "/tmp/gofind-suite/tests/$1"
}

echo "==> [5/6] Running dataset, role phone-masking, memory, planning & confirmation suites..."
run_suite dataset-validation.mjs
run_suite sample-dataset.mjs
run_suite dataset-append.mjs
run_suite dataset-replace.mjs
run_suite evaluation-identity.mjs
run_suite dataset-records.mjs
run_suite phase-two.mjs
run_suite phase-three.mjs
COMPOSE_PROJECT_NAME="$PROJECT" docker compose exec -T backend \
  node -e 'const fs=require("node:fs");fetch("http://127.0.0.1:8080/api/datasets/replace",{method:"POST",headers:{"Content-Type":"text/plain; charset=utf-8","X-Confirm-Replace":"true"},body:fs.readFileSync("/tmp/gofind-suite/data/sample-listings.json","utf8")}).then(r=>process.exit(r.ok?0:1))'
COMPOSE_PROJECT_NAME="$PROJECT" docker compose exec -T backend node --input-type=module < tests/phase-four.mjs

echo "==> [6/6] Running Phase 6 judge tools & all 6 Elimination Gates suite..."
run_suite phase-six.mjs

echo "ALL AUTOMATED SUITES PASSED!"
