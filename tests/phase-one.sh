#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
docker compose exec -T -e ORIGIN=http://frontend backend node --input-type=module < tests/phase-one.mjs
docker compose exec -T postgres psql -U postgres -d gofind -v ON_ERROR_STOP=1 <<'SQL'
DO $$
BEGIN
  IF has_table_privilege('ai_service_user','business.listings','SELECT')
     OR has_schema_privilege('ai_service_user','business','USAGE')
     OR has_table_privilege('backend_user','business.bookings','INSERT')
     OR has_table_privilege('backend_user','ai.model_calls','SELECT') THEN
    RAISE EXCEPTION 'Unexpected cross-schema or booking permission';
  END IF;
  IF NOT has_table_privilege('backend_user','business.messages','INSERT')
     OR NOT has_schema_privilege('ai_service_user','checkpoint','CREATE') THEN
    RAISE EXCEPTION 'Missing required grants';
  END IF;
END
$$;
SQL
echo 'Database permissions OK'
