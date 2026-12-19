BEGIN;
ALTER TABLE business.messages ADD COLUMN IF NOT EXISTS search_result jsonb;
COMMIT;
