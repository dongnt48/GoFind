BEGIN;
SELECT pg_advisory_xact_lock(77180203);

ALTER TABLE business.listings DROP CONSTRAINT IF EXISTS listings_single_owner_check;
GRANT UPDATE (display_name) ON business.users TO backend_user;

CREATE OR REPLACE FUNCTION business.clear_dataset()
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(77180203);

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

  UPDATE business.execution_log
    SET snapshot = jsonb_set(
      jsonb_set(snapshot, '{status}', '"cancelled"'::jsonb),
      '{plan,steps}',
      coalesce(
        (SELECT jsonb_agg(
          CASE WHEN step->>'status' = 'waiting'
            THEN jsonb_set(step, '{status}', '"cancelled"'::jsonb)
            ELSE step
          END ORDER BY ordinal)
         FROM jsonb_array_elements(snapshot->'plan'->'steps') WITH ORDINALITY AS x(step, ordinal)),
        '[]'::jsonb
      )
    )
    WHERE snapshot->>'status' = 'waiting';

  DELETE FROM business.users u
    WHERE u.role = 'owner' AND u.id <> 'U002'
      AND NOT EXISTS (SELECT 1 FROM business.conversations c WHERE c.user_id = u.id)
      AND NOT EXISTS (SELECT 1 FROM business.search_briefs b WHERE b.user_id = u.id)
      AND NOT EXISTS (SELECT 1 FROM business.audit_logs a WHERE a.actor_id = u.id);
END;
$$;

REVOKE ALL ON FUNCTION business.clear_dataset() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION business.clear_dataset() TO backend_user;

CREATE OR REPLACE FUNCTION business.reset_all()
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  tbl record;
BEGIN
  PERFORM pg_advisory_xact_lock(77180203);

  DELETE FROM business.audit_logs;
  DELETE FROM business.bookings;
  DELETE FROM business.outbound_messages;
  DELETE FROM business.confirmations;
  UPDATE business.viewing_slots SET is_open = true WHERE NOT is_open;

  DELETE FROM business.messages;
  DELETE FROM business.conversations;
  DELETE FROM business.search_briefs;
  DELETE FROM business.execution_log;

  DELETE FROM ai.model_calls;
  DELETE FROM ai.subtasks;
  DELETE FROM ai.task_plans;
  DELETE FROM ai.evaluation_tasks;
  DELETE FROM ai.evaluation_runs;

  FOR tbl IN SELECT tablename FROM pg_catalog.pg_tables WHERE schemaname = 'checkpoint' LOOP
    EXECUTE pg_catalog.format('DELETE FROM checkpoint.%I', tbl.tablename);
  END LOOP;

  DELETE FROM business.users u
    WHERE u.role <> 'owner'
       OR (u.id <> 'U002' AND NOT EXISTS (SELECT 1 FROM business.listings l WHERE l.owner_id = u.id));

  UPDATE business.catalogue_revision SET version = version + 1 WHERE singleton;
END;
$$;

REVOKE ALL ON FUNCTION business.reset_all() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION business.reset_all() TO backend_user;

COMMIT;
