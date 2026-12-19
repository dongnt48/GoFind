BEGIN;

CREATE OR REPLACE FUNCTION business.clear_dataset()
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  -- All import modes acquire this lock until the surrounding transaction finishes.
  PERFORM pg_advisory_xact_lock(77180203);

  -- Cancel references and simulated actions belonging to the replaced catalog.
  -- Preserve audit event history, while detaching references to removed confirmations.
  UPDATE business.audit_logs SET confirmation_id = NULL WHERE confirmation_id IS NOT NULL;
  DELETE FROM business.bookings;
  DELETE FROM business.outbound_messages;
  DELETE FROM business.confirmations;
  DELETE FROM business.viewing_slots;
  DELETE FROM business.listings;
  DELETE FROM business.places;

  UPDATE business.conversations
    SET last_result_ids = '{}', selected_listing_id = NULL, pending_question = NULL
    WHERE cardinality(last_result_ids) > 0 OR selected_listing_id IS NOT NULL OR pending_question IS NOT NULL;
  UPDATE business.search_briefs SET last_search_at = NULL WHERE last_search_at IS NOT NULL;
END;
$$;

REVOKE ALL ON FUNCTION business.clear_dataset() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION business.clear_dataset() TO backend_user;
COMMIT;
