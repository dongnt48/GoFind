BEGIN;
ALTER TABLE business.messages ADD COLUMN IF NOT EXISTS chat_details jsonb;
CREATE TABLE IF NOT EXISTS business.catalogue_revision (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  version integer NOT NULL DEFAULT 1
);
INSERT INTO business.catalogue_revision (singleton) VALUES (true) ON CONFLICT DO NOTHING;
GRANT SELECT, INSERT, UPDATE ON business.search_briefs TO backend_user;
GRANT SELECT, UPDATE ON business.catalogue_revision TO backend_user;
GRANT UPDATE (last_result_ids, selected_listing_id, pending_question) ON business.conversations TO backend_user;
COMMIT;
