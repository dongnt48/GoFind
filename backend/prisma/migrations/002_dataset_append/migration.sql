BEGIN;
-- Append requires only read and insert access to dataset tables.
GRANT SELECT, INSERT ON business.places, business.listings, business.viewing_slots TO backend_user;
COMMIT;
