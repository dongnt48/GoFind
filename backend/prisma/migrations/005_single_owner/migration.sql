BEGIN;
SELECT pg_advisory_xact_lock(77180203);

INSERT INTO business.users (id, display_name, role)
VALUES ('U002', 'Chủ nhà', 'owner')
ON CONFLICT (id) DO UPDATE
SET display_name = EXCLUDED.display_name, role = EXCLUDED.role;

ALTER TABLE business.listings DROP CONSTRAINT IF EXISTS listings_demo_owner_check;
UPDATE business.listings SET owner_id = 'U002', contact_name = 'Chủ nhà'
WHERE owner_id <> 'U002' OR contact_name <> 'Chủ nhà';

DELETE FROM business.users u
WHERE u.role = 'owner' AND u.id <> 'U002'
  AND NOT EXISTS (SELECT 1 FROM business.conversations c WHERE c.user_id = u.id)
  AND NOT EXISTS (SELECT 1 FROM business.search_briefs b WHERE b.user_id = u.id)
  AND NOT EXISTS (SELECT 1 FROM business.audit_logs a WHERE a.actor_id = u.id);

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'listings_single_owner_check' AND conrelid = 'business.listings'::regclass) THEN
    ALTER TABLE business.listings ADD CONSTRAINT listings_single_owner_check CHECK (owner_id = 'U002');
  END IF;
END $$;
COMMIT;
